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

const VALID_BLACKLIST_CATEGORIES = new Set([
  "archived_repo",
  "proprietary_assets",
  "non_commercial_or_paid",
  "unauthorized_mirror",
  "ip_trademark_risk",
  "missing_windows_release",
  "unverified_license",
  "admin_block",
]);

function isIsoDateString(value) {
  return typeof value === "string" && value.trim().length >= 10 && Number.isFinite(Date.parse(value));
}

export function validateBlacklist(blacklist, fileName = "catalog/blacklist.json") {
  const errors = [];
  if (!blacklist || typeof blacklist !== "object" || Array.isArray(blacklist)) {
    return [`${fileName}: must be a JSON object`];
  }
  if (blacklist.schemaVersion !== 1) {
    errors.push(`${fileName}: schemaVersion must be 1`);
  }
  const policy = blacklist.policy;
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    errors.push(`${fileName}: missing required object "policy"`);
  } else {
    if (policy.reviewIntervalDays !== 30) {
      errors.push(`${fileName}: policy.reviewIntervalDays must be strictly 30`);
    }
    if (policy.autoUnblockAllowed !== false) {
      errors.push(`${fileName}: policy.autoUnblockAllowed must be strictly false`);
    }
    if (policy.approvalAuthority !== "gran-administrador") {
      errors.push(`${fileName}: policy.approvalAuthority must be "gran-administrador"`);
    }
    if (typeof policy.adminHandle !== "string" || !/^@[A-Za-z0-9-]+$/.test(policy.adminHandle)) {
      errors.push(`${fileName}: policy.adminHandle must be a valid @handle`);
    }
    if (typeof policy.summary !== "string" || policy.summary.trim().length < 20) {
      errors.push(`${fileName}: policy.summary must be at least 20 characters`);
    }
  }

  if (!Array.isArray(blacklist.entries) || blacklist.entries.length === 0) {
    errors.push(`${fileName}: entries must be a non-empty array`);
    return errors;
  }

  const slugRe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const repoRe = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
  const seenSlugs = new Set();
  const seenRepos = new Set();

  for (const item of blacklist.entries) {
    const label = item?.slug || "<unknown>";
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`${fileName}: entry must be a JSON object`);
      continue;
    }
    if (typeof item.slug !== "string" || !slugRe.test(item.slug)) {
      errors.push(`${fileName}: invalid blacklist slug "${item.slug}"`);
    } else {
      if (seenSlugs.has(item.slug)) {
        errors.push(`${fileName}: duplicate blacklist slug "${item.slug}"`);
      }
      seenSlugs.add(item.slug);
    }
    if (typeof item.title !== "string" || item.title.trim().length === 0) {
      errors.push(`${fileName} (${label}): title must be non-empty`);
    }
    if (item.repo !== undefined) {
      if (typeof item.repo !== "string" || !repoRe.test(item.repo)) {
        errors.push(`${fileName} (${label}): invalid repo "${item.repo}"`);
      } else {
        const key = item.repo.toLowerCase();
        if (seenRepos.has(key)) {
          errors.push(`${fileName} (${label}): duplicate blacklist repo "${item.repo}"`);
        }
        seenRepos.add(key);
      }
    }
    if (!VALID_BLACKLIST_CATEGORIES.has(item.category)) {
      errors.push(`${fileName} (${label}): invalid category "${item.category}"`);
    }
    if (typeof item.reason !== "string" || item.reason.trim().length < 10) {
      errors.push(`${fileName} (${label}): reason must be at least 10 characters`);
    }
    if (typeof item.positiveChangeCriteria !== "string" || item.positiveChangeCriteria.trim().length < 10) {
      errors.push(`${fileName} (${label}): positiveChangeCriteria must be at least 10 characters`);
    }
    if (typeof item.addedBy !== "string" || item.addedBy.trim().length < 2) {
      errors.push(`${fileName} (${label}): addedBy must be non-empty`);
    }
    if (!isIsoDateString(item.addedAt)) {
      errors.push(`${fileName} (${label}): invalid ISO date addedAt "${item.addedAt}"`);
    }
    if (!isIsoDateString(item.lastCheckedAt)) {
      errors.push(`${fileName} (${label}): invalid ISO date lastCheckedAt "${item.lastCheckedAt}"`);
    }
    if (!isIsoDateString(item.nextReviewAt)) {
      errors.push(`${fileName} (${label}): invalid ISO date nextReviewAt "${item.nextReviewAt}"`);
    }
    if (
      isIsoDateString(item.lastCheckedAt) &&
      isIsoDateString(item.nextReviewAt) &&
      Date.parse(item.nextReviewAt) <= Date.parse(item.lastCheckedAt)
    ) {
      errors.push(`${fileName} (${label}): nextReviewAt must be after lastCheckedAt`);
    }
    if (typeof item.positiveChangeDetected !== "boolean") {
      errors.push(`${fileName} (${label}): positiveChangeDetected must be boolean`);
    }
  }
  return errors;
}

export function findBlacklistViolations(gameEntries, blacklist) {
  const violations = [];
  if (!blacklist || !Array.isArray(blacklist.entries)) return violations;
  const blockedBySlug = new Map();
  const blockedByRepo = new Map();
  for (const item of blacklist.entries) {
    if (item?.slug) blockedBySlug.set(item.slug, item);
    if (typeof item?.repo === "string" && item.repo.length > 0) {
      blockedByRepo.set(item.repo.toLowerCase(), item);
    }
  }

  for (const entry of gameEntries) {
    const bySlug = blockedBySlug.get(entry.slug);
    if (bySlug) {
      violations.push(
        `BLACKLIST_VIOLATION: "${entry.slug}" matches blacklisted slug "${bySlug.slug}" (${bySlug.category})`,
      );
      continue;
    }
    if (typeof entry.repo === "string" && entry.repo.length > 0) {
      const byRepo = blockedByRepo.get(entry.repo.toLowerCase());
      if (byRepo) {
        violations.push(
          `BLACKLIST_VIOLATION: "${entry.slug}" (${entry.repo}) matches blacklisted repo "${byRepo.repo}" (${byRepo.category})`,
        );
      }
    }
  }
  return violations;
}

export function runValidation() {
  const errors = [];
  for (const schemaName of [
    "game-entry.schema.json",
    "catalog-feed.schema.json",
    "blacklist.schema.json",
    "quality-policy.json",
  ]) {
    const raw = fs.readFileSync(path.join(contractsDir, schemaName), "utf8");
    const parsed = JSON.parse(raw);
    if (schemaName === "quality-policy.json") {
      errors.push(...validateQualityPolicy(parsed));
    }
  }

  const blacklistPath = path.join(repoRoot, "catalog", "blacklist.json");
  let blacklist = null;
  if (!fs.existsSync(blacklistPath)) {
    errors.push("catalog/blacklist.json: required blacklist file is missing");
  } else {
    blacklist = JSON.parse(fs.readFileSync(blacklistPath, "utf8"));
    errors.push(...validateBlacklist(blacklist, "catalog/blacklist.json"));
  }

  const catalogDir = path.join(repoRoot, "catalog", "games");
  const loadedEntries = [];
  let gameCount = 0;
  if (fs.existsSync(catalogDir)) {
    const files = fs.readdirSync(catalogDir).filter((f) => f.endsWith(".json")).sort();
    const slugs = new Set();
    const repos = new Set();
    for (const file of files) {
      const fullPath = path.join(catalogDir, file);
      const entry = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      loadedEntries.push(entry);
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

  if (blacklist) {
    errors.push(...findBlacklistViolations(loadedEntries, blacklist));
  }

  if (errors.length > 0) {
    console.error("Contract validation failed:\n- " + errors.join("\n- "));
    process.exit(1);
  }
  const blockedCount = blacklist?.entries?.length ?? 0;
  console.log(
    `Contracts valid (schemas + policy + ${blockedCount} blacklisted entries + ${gameCount} catalog game entries).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runValidation();
}
