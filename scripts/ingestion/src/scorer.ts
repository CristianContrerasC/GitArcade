import type {
  GameEntry,
  QualityBreakdown,
  QualityInfo,
  QualityPolicy,
  QualityTier,
  ReleaseAsset,
} from "@gitarcade/contracts";

export interface ScoreInput {
  entry: GameEntry;
  stars: number;
  forks: number;
  totalDownloads: number;
  daysSinceLastRelease: number;
  hasDescription: boolean;
  hasHomepage: boolean;
  hasCover: boolean;
  coverSource: "github_repo" | "external" | "fallback";
  windowsAssets: ReleaseAsset[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function evaluateQuality(input: ScoreInput, policy: QualityPolicy): QualityInfo {
  const { entry, windowsAssets } = input;
  const hasHttps = windowsAssets.every((a) => a.url.startsWith("https://"));
  const hasDigest = windowsAssets.some((a) => Boolean(a.sha256));
  const hasExplicitLicense =
    typeof entry.license === "string" &&
    entry.license.trim().length > 0 &&
    entry.license.toUpperCase() !== "NOASSERTION";

  // Hard gates
  const quarantined =
    (policy.hardGates.blockQuarantined && entry.status === "quarantine") ||
    (policy.hardGates.requireFree && entry.freeVerified !== true) ||
    (policy.hardGates.requireWindowsAsset && windowsAssets.length === 0) ||
    (policy.hardGates.requireHttpsAssets && !hasHttps) ||
    (policy.hardGates.requireExplicitLicense && !hasExplicitLicense);

  // Reception (max 40): stars (log scale up to 22) + downloads (up to 10) + itchRating (up to 8)
  const starPts = clamp(Math.log10(Math.max(1, input.stars) + 1) * 5.2, 0, 22);
  const dlPts = clamp(Math.log10(Math.max(1, input.totalDownloads) + 1) * 1.7, 0, 10);
  let itchPts = 0;
  if (entry.itchRating && entry.itchRating.votes > 0) {
    const conf = clamp(Math.log10(entry.itchRating.votes + 1) / 2.5, 0.2, 1);
    itchPts = clamp((entry.itchRating.score / 5) * 8 * conf, 0, 8);
  } else if (entry.sourceMode === "itch_github") {
    itchPts = 3; // Verified official itch.io link
  } else if (input.stars >= 1000) {
    itchPts = 6; // Strong public GitHub reception fallback
  }
  const reception = round1(clamp(starPts + dlPts + itchPts, 0, policy.weights.reception));

  // Maintenance (max 20)
  let recencyPts = 3;
  if (input.daysSinceLastRelease <= policy.staleDaysPenalty.fresh) recencyPts = 14;
  else if (input.daysSinceLastRelease <= policy.staleDaysPenalty.recent) recencyPts = 10;
  else if (input.daysSinceLastRelease <= policy.staleDaysPenalty.aging) recencyPts = 6;
  const forkPts = clamp(Math.log10(Math.max(1, input.forks) + 1) * 2.0, 0, 6);
  const maintenance = round1(clamp(recencyPts + forkPts, 0, policy.weights.maintenance));

  // Docs & License (max 15)
  const licensePts = hasExplicitLicense ? 8 : 0;
  const descPts = input.hasDescription || entry.summary.length >= 30 ? 4 : 1;
  const homePts = input.hasHomepage || entry.itchUrl ? 3 : 0;
  const docsLicense = round1(clamp(licensePts + descPts + homePts, 0, policy.weights.docsLicense));

  // Cover & Assets (max 10)
  let coverPts = 1;
  if (input.hasCover && input.coverSource === "github_repo") coverPts = 6;
  else if (input.hasCover && input.coverSource === "external") coverPts = 4;
  const assetPts = windowsAssets.length > 0 ? 4 : 0;
  const coverAssets = round1(clamp(coverPts + assetPts, 0, policy.weights.coverAssets));

  // Safety (max 15)
  const digestPts = hasDigest ? 8 : 0;
  const httpsPts = hasHttps && windowsAssets.length > 0 ? 4 : 0;
  const originPts = entry.status !== "quarantine" ? 3 : 0;
  const safety = round1(clamp(digestPts + httpsPts + originPts, 0, policy.weights.safety));

  const breakdown: QualityBreakdown = {
    reception,
    maintenance,
    docsLicense,
    coverAssets,
    safety,
  };

  const score = round1(
    clamp(
      reception + maintenance + docsLicense + coverAssets + safety,
      0,
      100,
    ),
  );

  let tier: QualityTier;
  if (quarantined) tier = "quarantine";
  else if (score >= policy.thresholds.featured) tier = "featured";
  else if (score >= policy.thresholds.verified) tier = "verified";
  else tier = "review";

  return { score, tier, breakdown };
}
