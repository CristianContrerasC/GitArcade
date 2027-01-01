import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { GameEntry, QualityPolicy } from "@gitarcade/contracts";
import { parseGitHubDigest, selectWindowsAssets } from "./assets.js";
import { evaluateBlacklistRepoSignal, isEntryBlacklisted } from "./blacklist-review.js";
import { buildOfflineDryRunGame, ingestEntry } from "./cli.js";
import { GitHubApiClient } from "./github-client.js";
import { evaluateQuality } from "./scorer.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const policy = JSON.parse(
  fs.readFileSync(path.resolve(here, "../../../packages/contracts/quality-policy.json"), "utf8"),
) as QualityPolicy;

test("selectWindowsAssets rejects Linux/macOS/debug assets even with x64/x86_64", () => {
  const assets = selectWindowsAssets([
    {
      name: "BrogueCE-v1.16-linux-x86_64.zip",
      browser_download_url: "https://github.com/a/b/releases/download/v1/linux.zip",
      size: 1000,
    },
    {
      name: "Game-macos-x64.zip",
      browser_download_url: "https://github.com/a/b/releases/download/v1/mac.zip",
      size: 1000,
    },
    {
      name: "Game-v1-windows-x86_64.dbg",
      browser_download_url: "https://github.com/a/b/releases/download/v1/game.dbg",
      size: 1000,
    },
    {
      name: "Game-v1-windows-x86_64.zip",
      browser_download_url: "https://github.com/a/b/releases/download/v1/win.zip",
      size: 2500,
      digest: "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    },
  ]);

  assert.equal(assets.length, 1);
  assert.equal(assets[0].os, "windows");
  assert.equal(assets[0].architecture, "x64");
  assert.equal(assets[0].format, "zip");
  assert.equal(
    assets[0].sha256,
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  );
});

test("parseGitHubDigest validates sha256 prefix and length", () => {
  assert.equal(parseGitHubDigest("sha256:bad"), undefined);
  assert.equal(parseGitHubDigest("md5:0123456789abcdef"), undefined);
  assert.equal(
    parseGitHubDigest("sha256:" + "A".repeat(64)),
    "a".repeat(64),
  );
});

test("evaluateQuality classifies strong game as featured", () => {
  const result = evaluateQuality(
    {
      entry: {
        slug: "test-game",
        title: "Test Game",
        summary: "Great free indie roguelike game with strong public reception.",
        provider: "github",
        repo: "owner/repo",
        sourceMode: "itch_github",
        itchUrl: "https://owner.itch.io/test-game",
        license: "MIT",
        freeVerified: true,
        tags: ["roguelike"],
      },
      stars: 7000,
      forks: 900,
      totalDownloads: 250000,
      daysSinceLastRelease: 20,
      hasDescription: true,
      hasHomepage: true,
      hasCover: true,
      coverSource: "github_repo",
      windowsAssets: [
        {
          name: "Test-Win64.zip",
          url: "https://github.com/owner/repo/releases/download/v1/Test-Win64.zip",
          size: 5000000,
          sha256: "a".repeat(64),
          os: "windows",
          architecture: "x64",
          format: "zip",
        },
      ],
    },
    policy,
  );
  assert.equal(result.tier, "featured");
  assert.ok(result.score >= 75);
});

test("evaluateQuality quarantines games without Windows asset", () => {
  const result = evaluateQuality(
    {
      entry: {
        slug: "no-win",
        title: "No Win",
        summary: "Game with missing Windows executable release asset.",
        provider: "github",
        repo: "owner/no-win",
        sourceMode: "github_oss",
        license: "MIT",
        freeVerified: true,
        tags: ["arcade"],
      },
      stars: 5000,
      forks: 200,
      totalDownloads: 10000,
      daysSinceLastRelease: 10,
      hasDescription: true,
      hasHomepage: true,
      hasCover: true,
      coverSource: "github_repo",
      windowsAssets: [],
    },
    policy,
  );
  assert.equal(result.tier, "quarantine");
});

test("evaluateQuality scores rich web_playable (provider web) as featured without Windows asset", () => {
  const entry: GameEntry = {
    slug: "conchetufight",
    title: "ConchetuFight",
    summary: "Juego chileno de peleas arcade 100% gratuito directo en tu navegador.",
    description:
      "ConchetuFight reúne personajes icónicos en combates arcade frenéticos jugables gratis desde la web oficial sin instalar nada.",
    highlights: [
      "Combates arcade 1v1 llenos de humor chileno.",
      "Jugable al instante en tu navegador sin descargar archivos.",
      "Múltiples luchadores con ataques especiales únicos.",
      "Totalmente gratuito en su web oficial.",
    ],
    screenshots: [
      { url: "https://conchetufight.cl/shot1.png", caption: "Combate principal" },
      { url: "https://conchetufight.cl/shot2.png", caption: "Selección de luchadores" },
    ],
    trailer: {
      youtubeId: "dQw4w9WgXcQ",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Gameplay oficial",
    },
    provider: "web",
    sourceMode: "web_playable",
    playUrl: "https://conchetufight.cl/jugar/",
    homepageUrl: "https://conchetufight.cl/",
    coverFallbackUrl: "https://conchetufight.cl/cover.png",
    license: "Freeware (Web Oficial)",
    freeVerified: true,
    tags: ["peleas", "lucha", "arcade", "indie", "chile"],
  };

  const result = evaluateQuality(
    {
      entry,
      stars: 0,
      forks: 0,
      totalDownloads: 0,
      daysSinceLastRelease: 0,
      hasDescription: true,
      hasHomepage: true,
      hasCover: true,
      coverSource: "external",
      windowsAssets: [],
    },
    policy,
  );
  assert.equal(result.tier, "featured");
  assert.ok(result.score >= 75);
});

test("evaluateQuality scores web_playable with partial media as verified and quarantines non-HTTPS playUrl", () => {
  const verifiedRes = evaluateQuality(
    {
      entry: {
        slug: "web-brawler",
        title: "Web Brawler",
        summary: "Un juego de peleas en navegador gratuito con portada y una captura.",
        description: "Combates rápidos gratuitos en línea directamente desde el navegador web.",
        screenshots: [{ url: "https://example.com/shot1.png" }],
        provider: "web",
        sourceMode: "web_playable",
        playUrl: "https://example.com/play/",
        license: "Freeware",
        freeVerified: true,
        tags: ["peleas"],
      },
      stars: 0,
      forks: 0,
      totalDownloads: 0,
      daysSinceLastRelease: 0,
      hasDescription: true,
      hasHomepage: true,
      hasCover: true,
      coverSource: "external",
      windowsAssets: [],
    },
    policy,
  );
  assert.equal(verifiedRes.tier, "verified");
  assert.ok(verifiedRes.score >= 50 && verifiedRes.score < 75);

  const quarantinedRes = evaluateQuality(
    {
      entry: {
        slug: "insecure-web",
        title: "Insecure Web",
        summary: "Juego web sin HTTPS que debe quedar en cuarentena.",
        provider: "web",
        sourceMode: "web_playable",
        playUrl: "http://example.com/play/",
        license: "Freeware",
        freeVerified: true,
        tags: ["peleas"],
      },
      stars: 0,
      forks: 0,
      totalDownloads: 0,
      daysSinceLastRelease: 0,
      hasDescription: true,
      hasHomepage: false,
      hasCover: false,
      coverSource: "fallback",
      windowsAssets: [],
    },
    policy,
  );
  assert.equal(quarantinedRes.tier, "quarantine");
});

test("ingestEntry handles web_playable for both provider web and provider github with 0 releases", async () => {
  const webEntry: GameEntry = {
    slug: "conchetufight",
    title: "ConchetuFight",
    summary: "Juego chileno de peleas arcade gratis en navegador.",
    description: "Combates arcade gratuitos en el navegador con luchadores locales y ataques especiales.",
    highlights: ["Combates rápidos", "Gratis en web"],
    screenshots: [
      { url: "https://conchetufight.cl/1.png" },
      { url: "https://conchetufight.cl/2.png" },
    ],
    trailer: {
      youtubeId: "dQw4w9WgXcQ",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    },
    provider: "web",
    sourceMode: "web_playable",
    playUrl: "https://conchetufight.cl/jugar/",
    homepageUrl: "https://conchetufight.cl/",
    coverFallbackUrl: "https://conchetufight.cl/cover.png",
    license: "Freeware (Web Oficial)",
    freeVerified: true,
    tags: ["peleas", "lucha", "arcade"],
  };

  let fetchCalls = 0;
  const mockClient = new GitHubApiClient({
    fetchImpl: async (input) => {
      fetchCalls += 1;
      const url = String(input);
      if (url.endsWith("/repos/lextrack/Conchetufight")) {
        return new Response(
          JSON.stringify({
            full_name: "lextrack/Conchetufight",
            default_branch: "main",
            description: "ConchetuFight web mirror",
            homepage: "https://conchetufight.cl/jugar/",
            stargazers_count: 15,
            forks_count: 2,
            pushed_at: new Date().toISOString(),
            license: { spdx_id: "MIT" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/releases")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    },
  });

  const webGame = await ingestEntry(webEntry, mockClient, policy);
  assert.ok(webGame);
  assert.equal(webGame.id, "web:conchetufight");
  assert.equal(webGame.playUrl, "https://conchetufight.cl/jugar/");
  assert.equal(webGame.quality.tier, "featured");
  assert.equal(fetchCalls, 0);

  const ghWebGame = await ingestEntry(
    {
      ...webEntry,
      provider: "github",
      repo: "lextrack/Conchetufight",
    },
    mockClient,
    policy,
  );
  assert.ok(ghWebGame);
  assert.equal(ghWebGame.id, "github:lextrack/Conchetufight");
  assert.equal(ghWebGame.stars, 15);
  assert.equal(ghWebGame.forks, 2);
  assert.equal(ghWebGame.releases.length, 0);
  assert.equal(ghWebGame.playUrl, "https://conchetufight.cl/jugar/");
  assert.equal(ghWebGame.quality.tier, "featured");

  const dryRunWeb = buildOfflineDryRunGame(webEntry, policy);
  assert.equal(dryRunWeb.id, "web:conchetufight");
  assert.equal(dryRunWeb.playUrl, "https://conchetufight.cl/jugar/");
  assert.equal(dryRunWeb.quality.tier, "featured");
});

test("blacklist review enforces manual Gran Administrador approval and never auto-unblocks", () => {
  const blacklist = {
    schemaVersion: 1 as const,
    policy: {
      reviewIntervalDays: 30 as const,
      autoUnblockAllowed: false as const,
      approvalAuthority: "gran-administrador" as const,
      adminHandle: "@CristianContrerasC",
      summary: "Revisión cada 30 días. Solo el Gran Administrador puede desbloquear entradas.",
    },
    entries: [
      {
        slug: "lucas-chess",
        title: "Lucas Chess R",
        repo: "lukasmonk/lucaschessR2",
        category: "archived_repo" as const,
        reason: "Repositorio archivado en solo lectura.",
        positiveChangeCriteria: "Desarchivado oficial con release Windows activo y SHA-256.",
        addedBy: "gran-administrador",
        addedAt: "2027-01-01T17:16:12Z",
        lastCheckedAt: "2027-01-01T17:16:12Z",
        nextReviewAt: "2027-01-31T17:16:12Z",
        positiveChangeDetected: false,
      },
      {
        slug: "vvvvvv",
        title: "VVVVVV",
        repo: "TerryCavanagh/VVVVVV",
        category: "non_commercial_or_paid" as const,
        reason: "Licencia no comercial y data.zip propietario.",
        positiveChangeCriteria: "Re-licenciamiento libre oficial completo.",
        addedBy: "gran-administrador",
        addedAt: "2027-01-01T17:16:12Z",
        lastCheckedAt: "2027-01-01T17:16:12Z",
        nextReviewAt: "2027-01-31T17:16:12Z",
        positiveChangeDetected: false,
      },
    ],
  };

  const hit = isEntryBlacklisted(
    { slug: "lucas-chess-alt", repo: "LukasMonk/LucasChessR2" },
    blacklist,
  );
  assert.equal(hit?.slug, "lucas-chess");

  const stillArchived = evaluateBlacklistRepoSignal(blacklist.entries[0], {
    archived: true,
    disabled: false,
    licenseSpdx: "GPL-3.0",
    windowsAssetsCount: 2,
    daysSincePush: 198,
  });
  assert.equal(stillArchived.candidatePositiveChange, false);
  assert.equal(stillArchived.requiresAdminApproval, true);
  assert.equal(stillArchived.autoUnblock, false);

  const unarchived = evaluateBlacklistRepoSignal(blacklist.entries[0], {
    archived: false,
    disabled: false,
    licenseSpdx: "GPL-3.0",
    windowsAssetsCount: 2,
    daysSincePush: 2,
  });
  assert.equal(unarchived.candidatePositiveChange, true);
  assert.equal(unarchived.requiresAdminApproval, true);
  assert.equal(unarchived.autoUnblock, false);

  const legalBlocked = evaluateBlacklistRepoSignal(blacklist.entries[1], {
    archived: false,
    disabled: false,
    licenseSpdx: "MIT",
    windowsAssetsCount: 1,
    daysSincePush: 1,
  });
  assert.equal(legalBlocked.candidatePositiveChange, false);
  assert.equal(legalBlocked.requiresAdminApproval, true);
  assert.equal(legalBlocked.autoUnblock, false);
});
