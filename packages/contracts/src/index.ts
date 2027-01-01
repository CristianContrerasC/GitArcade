export type ProviderId = "github" | "gitlab" | "gitea" | "feed" | "web";

export type SourceMode = "itch_github" | "github_oss" | "external_feed" | "web_playable";

export type QualityTier = "featured" | "verified" | "review" | "quarantine";

export type CoverSource = "github_repo" | "external" | "fallback";

export type AssetOs = "windows" | "linux" | "macos" | "other";

export type AssetArch = "x64" | "x86" | "arm64" | "unknown";

export type AssetFormat = "zip" | "exe" | "msi" | "other";

export interface ScreenshotItem {
  url: string;
  caption?: string;
}

export interface TrailerInfo {
  youtubeId: string;
  url: string;
  title?: string;
}

export interface GameEntry {
  slug: string;
  title: string;
  summary: string;
  description?: string;
  highlights?: string[];
  screenshots?: ScreenshotItem[];
  trailer?: TrailerInfo;
  provider: "github" | "web";
  repo?: string;
  sourceMode: "itch_github" | "github_oss" | "web_playable";
  playUrl?: string;
  itchUrl?: string;
  homepageUrl?: string;
  license: string;
  freeVerified: true;
  tags: string[];
  coverFallbackUrl?: string;
  coverPathCandidates?: string[];
  preferredAssetPattern?: string;
  entrypoint?: string;
  itchRating?: {
    score: number;
    votes: number;
  };
  status?: "active" | "quarantine";
  notes?: string;
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
  sha256?: string;
  os: AssetOs;
  architecture: AssetArch;
  format: AssetFormat;
  entrypoint?: string;
  downloadCount?: number;
}

export interface GameRelease {
  version: string;
  releasedAt: string;
  prerelease: boolean;
  notes?: string;
  assets: ReleaseAsset[];
}

export interface CoverInfo {
  source: CoverSource;
  url: string;
  sha256?: string;
}

export interface TrustInfo {
  hostDigestPresent: boolean;
  catalogVerified: boolean;
  originFeed: "official" | "community";
}

export interface QualityBreakdown {
  reception: number;
  maintenance: number;
  docsLicense: number;
  coverAssets: number;
  safety: number;
}

export interface QualityInfo {
  score: number;
  tier: QualityTier;
  breakdown: QualityBreakdown;
}

export interface CatalogGame {
  id: string;
  slug: string;
  provider: ProviderId;
  repo?: string;
  title: string;
  summary: string;
  description?: string;
  highlights?: string[];
  screenshots?: ScreenshotItem[];
  trailer?: TrailerInfo;
  sourceMode: SourceMode;
  playUrl?: string;
  itchUrl?: string;
  homepageUrl?: string;
  repoUrl: string;
  license: string;
  freeVerified: boolean;
  tags: string[];
  stars?: number;
  forks?: number;
  downloads?: number;
  cover: CoverInfo;
  trust: TrustInfo;
  quality: QualityInfo;
  releases: GameRelease[];
}

export interface CatalogFeed {
  schemaVersion: 1;
  feedId: string;
  name: string;
  generatedAt: string;
  games: CatalogGame[];
}

export interface RawReleaseFeed {
  releases: Array<{
    version: string;
    releasedAt: string | number;
    prerelease?: boolean;
    notes?: string;
    assets: Array<{
      name: string;
      url: string;
      size?: number;
      sha256?: string;
      os?: AssetOs;
      architecture?: AssetArch;
      format?: AssetFormat;
    }>;
  }>;
}

export interface QualityPolicy {
  version: number;
  weights: QualityBreakdown;
  thresholds: {
    featured: number;
    verified: number;
  };
  hardGates: {
    requireFree: boolean;
    requireWindowsAsset: boolean;
    requireHttpsAssets: boolean;
    requireExplicitLicense: boolean;
    blockQuarantined: boolean;
  };
  staleDaysPenalty: {
    fresh: number;
    recent: number;
    aging: number;
  };
}

export interface ReleaseProvider {
  readonly id: ProviderId;
  fetchReleases(repoOrUrl: string): Promise<GameRelease[]>;
  webUrl(repoOrUrl: string): string;
}

export type AppErrorCode =
  | "SSRF_BLOCKED"
  | "INSECURE_URL"
  | "HASH_MISMATCH"
  | "HASH_MISSING"
  | "ZIP_SLIP"
  | "ZIP_TOO_LARGE"
  | "NETWORK_ABORT"
  | "IO_ABORT"
  | "PERMISSION_DENIED"
  | "USER_CONFIRMATION_REQUIRED"
  | "NOT_FOUND"
  | "CANCELLED";

export type BlacklistCategory =
  | "archived_repo"
  | "proprietary_assets"
  | "non_commercial_or_paid"
  | "unauthorized_mirror"
  | "ip_trademark_risk"
  | "missing_windows_release"
  | "unverified_license"
  | "admin_block";

export interface BlacklistPolicy {
  reviewIntervalDays: 30;
  autoUnblockAllowed: false;
  approvalAuthority: "gran-administrador";
  adminHandle: string;
  summary: string;
}

export interface BlacklistEntry {
  slug: string;
  title: string;
  repo?: string;
  category: BlacklistCategory;
  reason: string;
  positiveChangeCriteria: string;
  addedBy: string;
  addedAt: string;
  lastCheckedAt: string;
  nextReviewAt: string;
  positiveChangeDetected: boolean;
  adminNotes?: string;
}

export interface CatalogBlacklist {
  schemaVersion: 1;
  policy: BlacklistPolicy;
  entries: BlacklistEntry[];
}

export const RETENTION_FIVE_YEARS_DAYS = 1825 as const;

export type FolderCriticality = "critical" | "high" | "standard";

export interface FolderRegistryEntry {
  folderId: string;
  code: string;
  path: string;
  domain: string;
  criticality: FolderCriticality;
  ownerRole: string;
  criticalFunctions: string[];
  notesFile: "PROJECT_NOTES.md";
  logsStreamDir: "telemetry/streams";
  retentionYears: 5;
}

export interface FolderRegistry {
  schemaVersion: 1;
  policy: {
    idPattern: string;
    retentionYears: 5;
    retentionDays: 1825;
    retentionStandard: "investment-grade-append-only-sha256";
    noFixLogsInNotes: true;
    notesFile: "PROJECT_NOTES.md";
    logsStreamDir: "telemetry/streams";
  };
  folders: FolderRegistryEntry[];
}

export type TelemetryEventType =
  | "agent_handoff"
  | "fix_applied"
  | "critical_observation"
  | "security_gate"
  | "performance_metric"
  | "release_milestone"
  | "trend_alert";

export type TelemetrySeverity = "info" | "notice" | "warning" | "critical";

export type TelemetryTrendDirection = "improving" | "stable" | "degrading" | "critical_drift";

export interface AgentTelemetryMetrics {
  spiralAttempt: 1 | 2 | 3;
  durationMs?: number;
  testsPassed?: number;
  testsFailed?: number;
  filesTouched?: number;
  regressionRiskScore: number;
  impactScore: number;
}

export interface AgentTelemetryTrend {
  direction: TelemetryTrendDirection;
  deviationSignal: boolean;
  recommendedDeviationAction?: string;
}

export interface AgentTelemetryEvent {
  eventId: string;
  schemaVersion: 1;
  timestamp: string;
  expiresAt: string;
  retentionClass: "investment_5y";
  folderId: string;
  folderPath: string;
  agentId: string;
  agentRole: string;
  releaseVersion: string;
  eventType: TelemetryEventType;
  severity: TelemetrySeverity;
  criticalFunction: string;
  summary: string;
  metrics: AgentTelemetryMetrics;
  trend: AgentTelemetryTrend;
  commitSha?: string;
  tags: string[];
  prevHash: string;
  entryHash: string;
}

export function canonicalGameId(provider: ProviderId, repoOrSlug: string): string {
  return `${provider}:${repoOrSlug}`;
}
