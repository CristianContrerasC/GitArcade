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
  const isWebPlayable = entry.sourceMode === "web_playable";
  const hasHttpsPlayUrl = typeof entry.playUrl === "string" && entry.playUrl.startsWith("https://");
  const hasHttpsAssets = windowsAssets.every((a) => a.url.startsWith("https://"));
  const hasDigest = windowsAssets.some((a) => Boolean(a.sha256));
  const hasExplicitLicense =
    typeof entry.license === "string" &&
    entry.license.trim().length > 0 &&
    entry.license.toUpperCase() !== "NOASSERTION";

  // Hard gates — keep github_oss / itch_github gates completely untouched
  const quarantined = isWebPlayable
    ? (policy.hardGates.blockQuarantined && entry.status === "quarantine") ||
      (policy.hardGates.requireFree && entry.freeVerified !== true) ||
      (policy.hardGates.requireHttpsAssets && (!hasHttpsPlayUrl || !hasHttpsAssets)) ||
      (policy.hardGates.requireExplicitLicense && !hasExplicitLicense)
    : (policy.hardGates.blockQuarantined && entry.status === "quarantine") ||
      (policy.hardGates.requireFree && entry.freeVerified !== true) ||
      (policy.hardGates.requireWindowsAsset && windowsAssets.length === 0) ||
      (policy.hardGates.requireHttpsAssets && !hasHttpsAssets) ||
      (policy.hardGates.requireExplicitLicense && !hasExplicitLicense);

  let reception: number;
  let maintenance: number;
  let docsLicense: number;
  let coverAssets: number;
  let safety: number;

  if (isWebPlayable) {
    const screenshotCount = entry.screenshots?.length ?? 0;
    const hasTrailer = Boolean(entry.trailer?.youtubeId);
    const hasRichDescription =
      input.hasDescription ||
      (typeof entry.description === "string" && entry.description.trim().length >= 40) ||
      entry.summary.trim().length >= 30;
    const hasHighlights = (entry.highlights?.length ?? 0) >= 2;
    const hasHomepage =
      input.hasHomepage || Boolean(entry.homepageUrl) || Boolean(entry.itchUrl) || hasHttpsPlayUrl;

    // Reception (max 40): curated web presentation + optional GitHub stars / itch rating
    const baseWebReception =
      (hasHttpsPlayUrl ? 14 : 0) +
      (hasRichDescription ? 4 : 0) +
      (hasTrailer ? 5 : 0) +
      (screenshotCount >= 2 ? 5 : screenshotCount === 1 ? 3 : 0) +
      (hasHighlights ? 2 : 0);
    const starPts = clamp(Math.log10(Math.max(1, input.stars) + 1) * 5.2, 0, 22);
    const dlPts = clamp(Math.log10(Math.max(1, input.totalDownloads) + 1) * 1.7, 0, 10);
    let itchPts = 0;
    if (entry.itchRating && entry.itchRating.votes > 0) {
      const conf = clamp(Math.log10(entry.itchRating.votes + 1) / 2.5, 0.2, 1);
      itchPts = clamp((entry.itchRating.score / 5) * 8 * conf, 0, 8);
    }
    const ghReception = starPts + dlPts + itchPts;
    const starBoost =
      entry.provider === "github" && input.stars > 0
        ? clamp(Math.log10(input.stars + 1) * 2.5, 0, 10)
        : 0;
    reception = round1(
      clamp(Math.max(ghReception, baseWebReception + starBoost), 0, policy.weights.reception),
    );

    // Maintenance (max 20)
    if (entry.provider === "github") {
      let recencyPts = 3;
      if (input.daysSinceLastRelease <= policy.staleDaysPenalty.fresh) recencyPts = 14;
      else if (input.daysSinceLastRelease <= policy.staleDaysPenalty.recent) recencyPts = 10;
      else if (input.daysSinceLastRelease <= policy.staleDaysPenalty.aging) recencyPts = 6;
      const forkPts = clamp(Math.log10(Math.max(1, input.forks) + 1) * 2.0, 0, 6);
      const ghMaintenance = recencyPts + forkPts;
      maintenance = round1(
        clamp(Math.max(ghMaintenance, hasHttpsPlayUrl ? 10 : 0), 0, policy.weights.maintenance),
      );
    } else {
      const liveWebPts = hasHttpsPlayUrl ? 12 : 0;
      const refPts = entry.homepageUrl || entry.repo ? 2 : 0;
      maintenance = round1(clamp(liveWebPts + refPts, 0, policy.weights.maintenance));
    }

    // Docs & License (max 15)
    const licensePts = hasExplicitLicense ? 8 : 0;
    const descPts =
      typeof entry.description === "string" && entry.description.trim().length >= 40
        ? 4
        : input.hasDescription || entry.summary.trim().length >= 30
          ? 3
          : 1;
    const homePts = hasHomepage ? 3 : 0;
    docsLicense = round1(clamp(licensePts + descPts + homePts, 0, policy.weights.docsLicense));

    // Cover & Assets (max 10): cover + screenshots + trailer
    const coverPts = input.hasCover ? 5 : 0;
    const shotPts = screenshotCount >= 2 ? 3 : screenshotCount === 1 ? 2 : 0;
    const trailerPts = hasTrailer ? 2 : 0;
    coverAssets = round1(clamp(coverPts + shotPts + trailerPts, 0, policy.weights.coverAssets));

    // Safety (max 15): HTTPS browser-sandboxed playUrl + non-quarantined status
    const httpsPlayPts = hasHttpsPlayUrl ? 10 : 0;
    const originPts = entry.status !== "quarantine" ? 3 : 0;
    const digestBonus = hasDigest ? 2 : 0;
    safety = round1(clamp(httpsPlayPts + originPts + digestBonus, 0, policy.weights.safety));
  } else {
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
    reception = round1(clamp(starPts + dlPts + itchPts, 0, policy.weights.reception));

    // Maintenance (max 20)
    let recencyPts = 3;
    if (input.daysSinceLastRelease <= policy.staleDaysPenalty.fresh) recencyPts = 14;
    else if (input.daysSinceLastRelease <= policy.staleDaysPenalty.recent) recencyPts = 10;
    else if (input.daysSinceLastRelease <= policy.staleDaysPenalty.aging) recencyPts = 6;
    const forkPts = clamp(Math.log10(Math.max(1, input.forks) + 1) * 2.0, 0, 6);
    maintenance = round1(clamp(recencyPts + forkPts, 0, policy.weights.maintenance));

    // Docs & License (max 15)
    const licensePts = hasExplicitLicense ? 8 : 0;
    const descPts = input.hasDescription || entry.summary.length >= 30 ? 4 : 1;
    const homePts = input.hasHomepage || entry.itchUrl ? 3 : 0;
    docsLicense = round1(clamp(licensePts + descPts + homePts, 0, policy.weights.docsLicense));

    // Cover & Assets (max 10)
    let coverPts = 1;
    if (input.hasCover && input.coverSource === "github_repo") coverPts = 6;
    else if (input.hasCover && input.coverSource === "external") coverPts = 4;
    const assetPts = windowsAssets.length > 0 ? 4 : 0;
    coverAssets = round1(clamp(coverPts + assetPts, 0, policy.weights.coverAssets));

    // Safety (max 15)
    const digestPts = hasDigest ? 8 : 0;
    const httpsPts = hasHttpsAssets && windowsAssets.length > 0 ? 4 : 0;
    const originPts = entry.status !== "quarantine" ? 3 : 0;
    safety = round1(clamp(digestPts + httpsPts + originPts, 0, policy.weights.safety));
  }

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
