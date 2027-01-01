import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonicalGameId,
  type CatalogFeed,
  type CatalogGame,
  type CoverInfo,
  type GameEntry,
  type GameRelease,
  type QualityPolicy,
} from "@gitarcade/contracts";
import { selectWindowsAssets, type GitHubReleaseAssetRaw } from "./assets.js";
import { isEntryBlacklisted, loadBlacklist, runBlacklistReview } from "./blacklist-review.js";
import { GitHubApiClient } from "./github-client.js";
import { evaluateQuality } from "./scorer.js";
import { fetchOsglCandidates, isOsglEnabled } from "./importers/osgl.js";

const DEFAULT_COVER_CANDIDATES = [
  "cover.png",
  "cover.jpg",
  "assets/cover.png",
  "docs/cover.png",
];

interface GitHubRepoRaw {
  full_name: string;
  default_branch: string;
  description: string | null;
  homepage: string | null;
  stargazers_count: number;
  forks_count: number;
  pushed_at: string;
  license: { spdx_id?: string | null } | null;
}

interface GitHubReleaseRaw {
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string;
  prerelease: boolean;
  draft: boolean;
  assets: GitHubReleaseAssetRaw[];
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function findRepoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../..");
}

function resolveCanonicalId(entry: GameEntry): string {
  if (entry.provider === "web") {
    return canonicalGameId("web", entry.slug);
  }
  return canonicalGameId(entry.provider, entry.repo ?? entry.slug);
}

function resolveRepoUrl(entry: GameEntry, fallbackHomepage?: string): string {
  if (entry.repo) {
    return `https://github.com/${entry.repo}`;
  }
  return entry.homepageUrl ?? fallbackHomepage ?? entry.playUrl ?? "";
}

async function resolveCover(
  client: GitHubApiClient,
  entry: GameEntry,
  defaultBranch?: string,
): Promise<CoverInfo> {
  if (entry.repo && defaultBranch) {
    const candidates = [...(entry.coverPathCandidates ?? []), ...DEFAULT_COVER_CANDIDATES];
    for (const rel of candidates) {
      if (rel.includes("..") || rel.startsWith("/") || rel.includes("\\")) continue;
      const url = `https://raw.githubusercontent.com/${entry.repo}/${defaultBranch}/${rel}`;
      if (await client.headOk(url)) {
        return { source: "github_repo", url };
      }
    }
  }
  if (entry.coverFallbackUrl?.startsWith("https://")) {
    return { source: "external", url: entry.coverFallbackUrl };
  }
  if (entry.repo) {
    const ogUrl = `https://opengraph.githubassets.com/1/${entry.repo}`;
    if (await client.headOk(ogUrl)) {
      return { source: "github_repo", url: ogUrl };
    }
  }
  return { source: "fallback", url: "" };
}

function loadEntries(repoRoot: string): GameEntry[] {
  const dir = path.join(repoRoot, "catalog", "games");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as GameEntry);
}

export function buildOfflineDryRunGame(entry: GameEntry, policy: QualityPolicy): CatalogGame {
  const isWebPlayable = entry.sourceMode === "web_playable";
  const syntheticAssets = isWebPlayable
    ? []
    : [
        {
          name: `${entry.slug}-win64.zip`,
          url: `https://github.com/${entry.repo}/releases`,
          size: 0,
          os: "windows" as const,
          architecture: "x64" as const,
          format: "zip" as const,
        },
      ];
  const cover: CoverInfo = entry.coverFallbackUrl?.startsWith("https://")
    ? { source: "external", url: entry.coverFallbackUrl }
    : { source: "fallback", url: "" };
  const quality = evaluateQuality(
    {
      entry,
      stars: 0,
      forks: 0,
      totalDownloads: 0,
      daysSinceLastRelease: isWebPlayable ? 0 : 30,
      hasDescription: Boolean(entry.description || entry.summary.length >= 30),
      hasHomepage: Boolean(entry.homepageUrl || entry.playUrl),
      hasCover: cover.source !== "fallback",
      coverSource: cover.source,
      windowsAssets: syntheticAssets,
    },
    policy,
  );
  return {
    id: resolveCanonicalId(entry),
    slug: entry.slug,
    provider: entry.provider,
    ...(entry.repo ? { repo: entry.repo } : {}),
    title: entry.title,
    summary: entry.summary,
    description: entry.description,
    highlights: entry.highlights,
    screenshots: entry.screenshots,
    trailer: entry.trailer,
    sourceMode: entry.sourceMode,
    ...(entry.playUrl ? { playUrl: entry.playUrl } : {}),
    itchUrl: entry.itchUrl,
    homepageUrl: entry.homepageUrl ?? (isWebPlayable ? entry.playUrl : undefined),
    repoUrl: resolveRepoUrl(entry),
    license: entry.license,
    freeVerified: entry.freeVerified,
    tags: entry.tags,
    cover,
    trust: {
      hostDigestPresent: false,
      catalogVerified: entry.status !== "quarantine",
      originFeed: "official",
    },
    quality,
    releases: [],
  };
}

export async function ingestEntry(
  entry: GameEntry,
  client: GitHubApiClient,
  policy: QualityPolicy,
): Promise<CatalogGame | null> {
  const isWebPlayable = entry.sourceMode === "web_playable";

  if (isWebPlayable && entry.provider === "web") {
    const cover: CoverInfo = entry.coverFallbackUrl?.startsWith("https://")
      ? { source: "external", url: entry.coverFallbackUrl }
      : { source: "fallback", url: "" };
    const quality = evaluateQuality(
      {
        entry,
        stars: 0,
        forks: 0,
        totalDownloads: 0,
        daysSinceLastRelease: 0,
        hasDescription: Boolean(entry.description || entry.summary.length >= 30),
        hasHomepage: Boolean(entry.homepageUrl || entry.playUrl),
        hasCover: cover.source !== "fallback",
        coverSource: cover.source,
        windowsAssets: [],
      },
      policy,
    );

    if (quality.tier === "quarantine") {
      console.warn(`SKIP/QUARANTINE ${entry.slug} (web_playable, score=${quality.score})`);
      return null;
    }

    const game: CatalogGame = {
      id: resolveCanonicalId(entry),
      slug: entry.slug,
      provider: "web",
      ...(entry.repo ? { repo: entry.repo } : {}),
      title: entry.title,
      summary: entry.summary,
      description: entry.description,
      highlights: entry.highlights,
      screenshots: entry.screenshots,
      trailer: entry.trailer,
      sourceMode: "web_playable",
      playUrl: entry.playUrl,
      itchUrl: entry.itchUrl,
      homepageUrl: entry.homepageUrl ?? entry.playUrl,
      repoUrl: resolveRepoUrl(entry),
      license: entry.license,
      freeVerified: entry.freeVerified,
      tags: entry.tags,
      cover,
      trust: {
        hostDigestPresent: false,
        catalogVerified: true,
        originFeed: "official",
      },
      quality,
      releases: [],
    };
    console.log(
      `OK ${entry.slug} (web): score=${quality.score} (${quality.tier}) cover=${cover.source} playUrl=${entry.playUrl}`,
    );
    return game;
  }

  if (!entry.repo) {
    throw new Error(`Missing required GitHub repo for ${entry.slug}`);
  }

  const repo = await client.getJson<GitHubRepoRaw>(`https://api.github.com/repos/${entry.repo}`);
  let rawReleases: GitHubReleaseRaw[] = [];
  if (isWebPlayable) {
    try {
      rawReleases = await client.getJson<GitHubReleaseRaw[]>(
        `https://api.github.com/repos/${entry.repo}/releases?per_page=15`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("HTTP 404")) {
        rawReleases = [];
      } else {
        throw err;
      }
    }
  } else {
    rawReleases = await client.getJson<GitHubReleaseRaw[]>(
      `https://api.github.com/repos/${entry.repo}/releases?per_page=15`,
    );
  }

  const releases: GameRelease[] = [];
  let totalDownloads = 0;
  for (const rel of rawReleases) {
    if (rel.draft) continue;
    for (const a of rel.assets) totalDownloads += a.download_count ?? 0;
    const winAssets = selectWindowsAssets(rel.assets, {
      preferredPattern: entry.preferredAssetPattern,
      entrypoint: entry.entrypoint,
    });
    if (winAssets.length === 0) continue;
    releases.push({
      version: rel.tag_name,
      releasedAt: rel.published_at,
      prerelease: rel.prerelease,
      notes: (rel.body ?? "").slice(0, 2000),
      assets: winAssets,
    });
  }

  // Always prefer stable (non-prerelease) releases first
  releases.sort((a, b) => Number(a.prerelease) - Number(b.prerelease));
  const stable = releases[0];
  const winAssets = stable?.assets ?? [];
  const cover = await resolveCover(client, entry, repo.default_branch);
  const lastDate = stable?.releasedAt ? new Date(stable.releasedAt) : new Date(repo.pushed_at);
  const daysSince = Math.max(0, (Date.now() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
  const hostDigestPresent = winAssets.some((a) => Boolean(a.sha256));
  const repoHomepage = repo.homepage?.startsWith("https://") ? repo.homepage : undefined;

  const quality = evaluateQuality(
    {
      entry,
      stars: repo.stargazers_count,
      forks: repo.forks_count,
      totalDownloads,
      daysSinceLastRelease: daysSince,
      hasDescription: Boolean(repo.description || entry.description),
      hasHomepage: Boolean(repo.homepage || entry.homepageUrl || (isWebPlayable && entry.playUrl)),
      hasCover: cover.source !== "fallback",
      coverSource: cover.source,
      windowsAssets: winAssets,
    },
    policy,
  );

  if (quality.tier === "quarantine") {
    console.warn(`SKIP/QUARANTINE ${entry.slug} (score=${quality.score}, assets=${winAssets.length})`);
    return null;
  }

  const game: CatalogGame = {
    id: resolveCanonicalId(entry),
    slug: entry.slug,
    provider: entry.provider,
    repo: entry.repo,
    title: entry.title,
    summary: entry.summary,
    description: entry.description,
    highlights: entry.highlights,
    screenshots: entry.screenshots,
    trailer: entry.trailer,
    sourceMode: entry.sourceMode,
    ...(entry.playUrl ? { playUrl: entry.playUrl } : {}),
    itchUrl: entry.itchUrl,
    homepageUrl: entry.homepageUrl ?? repoHomepage ?? (isWebPlayable ? entry.playUrl : undefined),
    repoUrl: resolveRepoUrl(entry, repoHomepage),
    license: entry.license,
    freeVerified: entry.freeVerified,
    tags: entry.tags,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    downloads: totalDownloads,
    cover,
    trust: {
      hostDigestPresent,
      catalogVerified: true,
      originFeed: "official",
    },
    quality,
    releases: releases.slice(0, 3),
  };
  console.log(
    `OK ${entry.slug}: score=${quality.score} (${quality.tier}) digest=${hostDigestPresent} cover=${cover.source} releases=${releases.length}`,
  );
  return game;
}

async function run(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");
  const validateOnly = args.has("--validate-only");
  const reviewBlacklist = args.has("--review-blacklist");
  const forceReview = args.has("--force-review");
  const repoRoot = findRepoRoot();
  const outDir = path.join(repoRoot, "dist-catalog");

  const blacklist = loadBlacklist(repoRoot);

  if (reviewBlacklist) {
    const client = new GitHubApiClient({
      token: process.env.GITHUB_TOKEN,
      cachePath: path.join(repoRoot, ".gitarcade-data", "etag-cache.json"),
    });
    const review = await runBlacklistReview(client, blacklist, { force: forceReview });
    client.saveCache();
    console.log(review.markdownReport);
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${review.markdownReport}\n`, "utf8");
    }
    return;
  }

  const policy = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "packages", "contracts", "quality-policy.json"), "utf8"),
  ) as QualityPolicy;
  const entries = loadEntries(repoRoot);

  if (entries.length === 0) {
    console.error("No catalog entries found in catalog/games/.");
    process.exit(1);
  }

  const blacklistedViolations = entries
    .map((entry) => ({ entry, hit: isEntryBlacklisted(entry, blacklist) }))
    .filter((x) => Boolean(x.hit));
  if (blacklistedViolations.length > 0) {
    for (const v of blacklistedViolations) {
      console.error(
        `BLACKLIST_VIOLATION: "${v.entry.slug}" (${v.entry.repo ?? "no-repo"}) is blocked in catalog/blacklist.json (${v.hit?.category}). Only ${blacklist.policy.adminHandle} may authorize removal.`,
      );
    }
    process.exit(1);
  }

  if (validateOnly || dryRun) {
    const games = entries.map((e) => buildOfflineDryRunGame(e, policy));
    console.log(
      `Ingestion ${validateOnly ? "validate-only" : "dry-run"} OK: ${games.length} entries checked (zero network clone, ${blacklist.entries.length} blacklist entries respected).`,
    );
    return;
  }

  const client = new GitHubApiClient({
    token: process.env.GITHUB_TOKEN,
    cachePath: path.join(repoRoot, ".gitarcade-data", "etag-cache.json"),
  });

  if (isOsglEnabled()) {
    const candidates = await fetchOsglCandidates(client, process.env.OSGL_REPO, 10);
    console.log(`OSGL CC0 importer enabled: fetched ${candidates.length} candidate filenames.`);
  }

  const games: CatalogGame[] = [];
  const errors: string[] = [];

  for (const entry of entries) {
    try {
      const game = await ingestEntry(entry, client, policy);
      if (game) {
        games.push(game);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${entry.slug}: ${msg}`);
      console.error(`ERR ${entry.slug}: ${msg}`);
    }
  }

  client.saveCache();

  if (games.length === 0) {
    console.error("Zero games passed ingestion. Aborting without writing empty feed.");
    process.exit(1);
  }

  games.sort((a, b) => b.quality.score - a.quality.score || a.title.localeCompare(b.title));

  const feed: CatalogFeed = {
    schemaVersion: 1,
    feedId: "official",
    name: "GitArcade Official Catalog",
    generatedAt: new Date().toISOString(),
    games,
  };

  fs.mkdirSync(path.join(outDir, "manifests"), { recursive: true });
  const catalogPath = path.join(outDir, "catalog.json");
  fs.writeFileSync(catalogPath, JSON.stringify(feed, null, 2), "utf8");

  const sums: string[] = [`${sha256File(catalogPath)}  catalog.json`];
  for (const game of games) {
    const manifestName = `manifests/${game.slug}.json`;
    const manifestPath = path.join(outDir, manifestName);
    fs.writeFileSync(manifestPath, JSON.stringify(game, null, 2), "utf8");
    sums.push(`${sha256File(manifestPath)}  ${manifestName}`);
  }
  fs.writeFileSync(path.join(outDir, "SHA256SUMS.txt"), sums.join("\n") + "\n", "utf8");

  console.log(`Generated ${outDir}/catalog.json (${games.length} games, ${errors.length} warnings).`);
  if (errors.length > 0 && errors.length === entries.length) {
    process.exit(1);
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (isMain) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
