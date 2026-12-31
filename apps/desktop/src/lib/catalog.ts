import type { CatalogFeed, CatalogGame } from "@gitarcade/contracts";

export interface FeedSubscription {
  id: string;
  name: string;
  url: string;
  official: boolean;
  enabled: boolean;
}

export const DEFAULT_OFFICIAL_FEED_URL =
  import.meta.env.VITE_CATALOG_FEED_URL ||
  "https://github.com/CristianContrerasC/GitArcade/releases/download/catalog-latest/catalog.json";

export const DEFAULT_FEEDS: FeedSubscription[] = [
  {
    id: "official",
    name: "Catálogo Oficial GitArcade",
    url: DEFAULT_OFFICIAL_FEED_URL,
    official: true,
    enabled: true,
  },
];

export function filterAndSortGames(
  games: CatalogGame[],
  opts: {
    query: string;
    sourceFilter: "all" | "itch_github" | "github_oss" | "community";
    tag: string;
    sort: "score" | "stars" | "downloads" | "title";
  },
): CatalogGame[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = games.filter((g) => {
    if (opts.sourceFilter === "itch_github" && g.sourceMode !== "itch_github") return false;
    if (opts.sourceFilter === "github_oss" && g.sourceMode !== "github_oss") return false;
    if (opts.sourceFilter === "community" && g.trust.originFeed !== "community") return false;
    if (opts.tag !== "all" && !g.tags.includes(opts.tag)) return false;
    if (q) {
      const hay = `${g.title} ${g.summary} ${g.tags.join(" ")} ${g.repo}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (opts.sort === "stars") return (b.stars ?? 0) - (a.stars ?? 0);
    if (opts.sort === "downloads") return (b.downloads ?? 0) - (a.downloads ?? 0);
    if (opts.sort === "title") return a.title.localeCompare(b.title);
    return b.quality.score - a.quality.score || a.title.localeCompare(b.title);
  });
}

export function normalizeFeedGames(feed: CatalogFeed, official: boolean): CatalogGame[] {
  return (feed.games ?? []).map((g) => ({
    ...g,
    trust: {
      ...g.trust,
      catalogVerified: official ? g.trust.catalogVerified : false,
      originFeed: official ? "official" : "community",
    },
  }));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function gradientForSlug(slug: string): string {
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  const h1 = hash % 360;
  const h2 = (h1 + 48) % 360;
  return `linear-gradient(135deg, hsl(${h1} 60% 24%), hsl(${h2} 55% 13%))`;
}
