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

export type GenreId =
  | "all"
  | "accion"
  | "plataforma"
  | "rpg"
  | "carreras"
  | "simulacion"
  | "peleas"
  | "estrategia"
  | "puzle"
  | "ritmo";

export interface GenreDefinition {
  id: GenreId;
  label: string;
  tags: readonly string[];
}

export const GENRE_FILTERS: readonly GenreDefinition[] = [
  { id: "all", label: "Todos", tags: [] },
  {
    id: "accion",
    label: "Acción",
    tags: [
      "accion",
      "action",
      "arcade",
      "shooter",
      "fps",
      "tps",
      "bullet-hell",
      "shmup",
      "twin-stick",
      "arena",
      "mech",
      "rhythm",
      "hack-and-slash",
      "action-arcade",
    ],
  },
  {
    id: "plataforma",
    label: "Plataforma",
    tags: [
      "plataforma",
      "plataformas",
      "platformer",
      "platform",
      "metroidvania",
      "jump-and-run",
      "side-scroller",
    ],
  },
  {
    id: "rpg",
    label: "RPG",
    tags: [
      "rpg",
      "roguelike",
      "roguelite",
      "arpg",
      "action-rpg",
      "jrpg",
      "tactical-rpg",
      "dungeon-crawler",
      "adventure",
      "aventura",
      "monster-tamer",
    ],
  },
  {
    id: "carreras",
    label: "Carreras",
    tags: [
      "carreras",
      "racing",
      "race",
      "kart",
      "rally",
      "driving",
      "motorsport",
      "drift",
    ],
  },
  {
    id: "simulacion",
    label: "Simulación",
    tags: [
      "simulacion",
      "simulation",
      "sim",
      "sandbox",
      "strategy",
      "estrategia",
      "rts",
      "4x",
      "tycoon",
      "city-builder",
      "management",
      "physics",
      "building",
      "factory",
      "automation",
      "flight",
      "survival",
    ],
  },
  {
    id: "peleas",
    label: "Peleas",
    tags: [
      "peleas",
      "pelea",
      "lucha",
      "fighting",
      "fighter",
      "brawler",
      "beat-em-up",
      "beatemup",
      "versus",
      "martial-arts",
      "wrestling",
      "smash",
    ],
  },
  {
    id: "estrategia",
    label: "Estrategia",
    tags: [
      "estrategia",
      "strategy",
      "rts",
      "real-time-strategy",
      "turn-based-strategy",
      "4x",
      "tablero",
      "board-game",
      "tower-defense",
      "tactica",
      "tactics",
      "ajedrez",
      "chess",
    ],
  },
  {
    id: "puzle",
    label: "Puzles",
    tags: [
      "puzle",
      "puzles",
      "puzzle",
      "logica",
      "logic",
      "rompecabezas",
      "habilidad",
    ],
  },
  {
    id: "ritmo",
    label: "Ritmo",
    tags: [
      "ritmo",
      "rhythm",
      "rhythm-game",
      "musica",
      "music",
      "stepmania",
    ],
  },
] as const;

const GENRE_TAG_SETS: Record<GenreId, ReadonlySet<string>> = {
  all: new Set(),
  accion: new Set(GENRE_FILTERS[1].tags),
  plataforma: new Set(GENRE_FILTERS[2].tags),
  rpg: new Set(GENRE_FILTERS[3].tags),
  carreras: new Set(GENRE_FILTERS[4].tags),
  simulacion: new Set(GENRE_FILTERS[5].tags),
  peleas: new Set(GENRE_FILTERS[6].tags),
  estrategia: new Set(GENRE_FILTERS[7].tags),
  puzle: new Set(GENRE_FILTERS[8].tags),
  ritmo: new Set(GENRE_FILTERS[9].tags),
};

function normalizeTag(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function isWebPlayable(game: Pick<CatalogGame, "sourceMode" | "playUrl">): boolean {
  return (
    game.sourceMode === "web_playable" &&
    typeof game.playUrl === "string" &&
    game.playUrl.startsWith("https://")
  );
}

export function matchesGenre(game: Pick<CatalogGame, "tags">, genre: GenreId): boolean {
  if (genre === "all") return true;
  const tagSet = GENRE_TAG_SETS[genre];
  if (!tagSet) return false;
  return game.tags.some((t) => tagSet.has(normalizeTag(t)));
}

export function countGamesByGenre(games: CatalogGame[]): Record<GenreId, number> {
  const counts: Record<GenreId, number> = {
    all: games.length,
    accion: 0,
    plataforma: 0,
    rpg: 0,
    carreras: 0,
    simulacion: 0,
    peleas: 0,
    estrategia: 0,
    puzle: 0,
    ritmo: 0,
  };
  for (const game of games) {
    for (const def of GENRE_FILTERS) {
      if (def.id !== "all" && matchesGenre(game, def.id)) {
        counts[def.id] += 1;
      }
    }
  }
  return counts;
}

export function filterAndSortGames(
  games: CatalogGame[],
  opts: {
    query: string;
    sourceFilter: "all" | "itch_github" | "github_oss" | "web_playable" | "community";
    genre?: GenreId;
    tag: string;
    sort: "score" | "stars" | "downloads" | "title";
  },
): CatalogGame[] {
  const q = opts.query.trim().toLowerCase();
  const genre = opts.genre ?? "all";
  const filtered = games.filter((g) => {
    if (opts.sourceFilter === "itch_github" && g.sourceMode !== "itch_github") return false;
    if (opts.sourceFilter === "github_oss" && g.sourceMode !== "github_oss") return false;
    if (opts.sourceFilter === "web_playable" && g.sourceMode !== "web_playable") return false;
    if (opts.sourceFilter === "community" && g.trust.originFeed !== "community") return false;
    if (genre !== "all" && !matchesGenre(g, genre)) return false;
    if (opts.tag !== "all" && !g.tags.includes(opts.tag)) return false;
    if (q) {
      const hay = `${g.title} ${g.summary} ${g.tags.join(" ")} ${g.repo ?? ""}`.toLowerCase();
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
