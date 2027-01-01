import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.resolve(here, "..");
const repoRoot = path.resolve(contractsDir, "../..");

export function isHttpsUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateGameEntry(entry, fileName = "<memory>") {
  const errors = [];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return [`${fileName}: must be a JSON object`];
  }

  const required = [
    "slug",
    "title",
    "summary",
    "provider",
    "sourceMode",
    "license",
    "freeVerified",
    "tags",
  ];
  for (const key of required) {
    if (entry[key] === undefined || entry[key] === null) {
      errors.push(`${fileName}: missing required field "${key}"`);
    }
  }

  if (typeof entry.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug)) {
    errors.push(`${fileName}: invalid slug "${entry.slug}"`);
  }

  const validSourceModes = new Set(["itch_github", "github_oss", "web_playable"]);
  if (!validSourceModes.has(entry.sourceMode)) {
    errors.push(`${fileName}: invalid sourceMode "${entry.sourceMode}"`);
  }

  const isWebPlayable = entry.sourceMode === "web_playable";
  const validProviders = isWebPlayable ? new Set(["github", "web"]) : new Set(["github"]);
  if (!validProviders.has(entry.provider)) {
    errors.push(`${fileName}: unsupported provider "${entry.provider}" for sourceMode "${entry.sourceMode}"`);
  }

  const repoPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
  if (entry.provider === "github" || !isWebPlayable) {
    if (typeof entry.repo !== "string" || !repoPattern.test(entry.repo)) {
      errors.push(`${fileName}: invalid or missing repo "${entry.repo}"`);
    }
  } else if (entry.repo !== undefined) {
    if (typeof entry.repo !== "string" || !repoPattern.test(entry.repo)) {
      errors.push(`${fileName}: invalid optional reference repo "${entry.repo}"`);
    }
  }

  if (isWebPlayable) {
    if (!isHttpsUrl(entry.playUrl)) {
      errors.push(`${fileName}: sourceMode "web_playable" requires a valid https:// playUrl`);
    }
  } else if (entry.playUrl !== undefined && !isHttpsUrl(entry.playUrl)) {
    errors.push(`${fileName}: playUrl must use https://`);
  }

  if (entry.sourceMode === "itch_github") {
    if (!isHttpsUrl(entry.itchUrl) || !/^https:\/\/[a-z0-9-]+\.itch\.io\/[a-z0-9-]+\/?$/.test(entry.itchUrl)) {
      errors.push(`${fileName}: sourceMode "itch_github" requires a valid https://*.itch.io/* itchUrl`);
    }
  } else if (entry.itchUrl !== undefined && !isHttpsUrl(entry.itchUrl)) {
    errors.push(`${fileName}: itchUrl must use https://`);
  }
  if (entry.homepageUrl !== undefined && !isHttpsUrl(entry.homepageUrl)) {
    errors.push(`${fileName}: homepageUrl must use https://`);
  }
  if (entry.coverFallbackUrl !== undefined && !isHttpsUrl(entry.coverFallbackUrl)) {
    errors.push(`${fileName}: coverFallbackUrl must use https://`);
  }
  if (entry.screenshots !== undefined) {
    if (!Array.isArray(entry.screenshots)) {
      errors.push(`${fileName}: screenshots must be an array`);
    } else {
      for (const s of entry.screenshots) {
        if (!s || !isHttpsUrl(s.url)) {
          errors.push(`${fileName}: screenshot url must use https://`);
        }
      }
    }
  }
  if (entry.trailer !== undefined) {
    if (
      !entry.trailer ||
      typeof entry.trailer.youtubeId !== "string" ||
      !/^[A-Za-z0-9_-]{11}$/.test(entry.trailer.youtubeId) ||
      !isHttpsUrl(entry.trailer.url)
    ) {
      errors.push(`${fileName}: trailer requires valid 11-char youtubeId and https url`);
    }
  }
  if (entry.freeVerified !== true) {
    errors.push(`${fileName}: freeVerified must be strictly true`);
  }
  if (typeof entry.license !== "string" || entry.license.trim().length === 0) {
    errors.push(`${fileName}: license must be non-empty`);
  }
  if (typeof entry.summary !== "string" || entry.summary.trim().length < 10) {
    errors.push(`${fileName}: summary must be at least 10 characters`);
  }
  if (!Array.isArray(entry.tags) || entry.tags.length === 0 || entry.tags.length > 8) {
    errors.push(`${fileName}: tags must contain 1 to 8 items`);
  } else {
    const seen = new Set();
    for (const t of entry.tags) {
      if (typeof t !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t)) {
        errors.push(`${fileName}: invalid tag "${t}"`);
      }
      if (seen.has(t)) errors.push(`${fileName}: duplicate tag "${t}"`);
      seen.add(t);
    }
  }
  if (entry.entrypoint !== undefined) {
    if (
      typeof entry.entrypoint !== "string" ||
      entry.entrypoint.includes("..") ||
      entry.entrypoint.startsWith("/") ||
      /^[A-Za-z]:/.test(entry.entrypoint) ||
      entry.entrypoint.includes("\\") ||
      !/\.exe$/i.test(entry.entrypoint)
    ) {
      errors.push(`${fileName}: entrypoint must be a safe relative .exe path`);
    }
  }
  if (entry.coverPathCandidates !== undefined) {
    if (!Array.isArray(entry.coverPathCandidates)) {
      errors.push(`${fileName}: coverPathCandidates must be an array`);
    } else {
      for (const c of entry.coverPathCandidates) {
        if (typeof c !== "string" || c.includes("..") || c.startsWith("/") || c.includes("\\")) {
          errors.push(`${fileName}: unsafe coverPathCandidate "${c}"`);
        }
      }
    }
  }
  if (entry.status !== undefined && entry.status !== "active" && entry.status !== "quarantine") {
    errors.push(`${fileName}: invalid status "${entry.status}"`);
  }
  return errors;
}

export function validateQualityPolicy(policy) {
  const errors = [];
  const total =
    policy.weights.reception +
    policy.weights.maintenance +
    policy.weights.docsLicense +
    policy.weights.coverAssets +
    policy.weights.safety;
  if (total !== 100) {
    errors.push(`quality-policy.json: weights must sum to 100 (got ${total})`);
  }
  if (!(policy.thresholds.featured > policy.thresholds.verified)) {
    errors.push("quality-policy.json: featured threshold must exceed verified threshold");
  }
  return errors;
}

export function runValidation() {
  const errors = [];
  for (const schemaName of ["game-entry.schema.json", "catalog-feed.schema.json", "quality-policy.json"]) {
    const raw = fs.readFileSync(path.join(contractsDir, schemaName), "utf8");
    const parsed = JSON.parse(raw);
    if (schemaName === "quality-policy.json") {
      errors.push(...validateQualityPolicy(parsed));
    }
  }

  const catalogDir = path.join(repoRoot, "catalog", "games");
  let gameCount = 0;
  if (fs.existsSync(catalogDir)) {
    const files = fs.readdirSync(catalogDir).filter((f) => f.endsWith(".json")).sort();
    const slugs = new Set();
    const repos = new Set();
    for (const file of files) {
      const fullPath = path.join(catalogDir, file);
      const entry = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      const fileErrors = validateGameEntry(entry, file);
      errors.push(...fileErrors);
      if (path.basename(file, ".json") !== entry.slug) {
        errors.push(`${file}: filename must match slug "${entry.slug}"`);
      }
      if (slugs.has(entry.slug)) errors.push(`${file}: duplicate slug "${entry.slug}"`);
      slugs.add(entry.slug);
      if (typeof entry.repo === "string" && entry.repo.length > 0) {
        const repoKey = entry.repo.toLowerCase();
        if (repos.has(repoKey)) errors.push(`${file}: duplicate repo "${entry.repo}"`);
        repos.add(repoKey);
      }
      gameCount += 1;
    }
  }

  if (errors.length > 0) {
    console.error("Contract validation failed:\n- " + errors.join("\n- "));
    process.exit(1);
  }
  console.log(`Contracts valid (schemas + policy + ${gameCount} catalog game entries).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runValidation();
}
