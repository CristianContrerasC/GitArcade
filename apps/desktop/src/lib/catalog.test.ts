import { describe, expect, it } from "vitest";
import type { CatalogGame } from "@gitarcade/contracts";
import {
  GENRE_FILTERS,
  countGamesByGenre,
  filterAndSortGames,
  formatBytes,
  isWebPlayable,
  matchesGenre,
  normalizeFeedGames,
} from "./catalog";

const makeGame = (overrides: Partial<CatalogGame>): CatalogGame => ({
  id: "github:a/b",
  slug: "game-a",
  provider: "github",
  repo: "a/b",
  title: "Game A",
  summary: "Awesome free game.",
  sourceMode: "itch_github",
  repoUrl: "https://github.com/a/b",
  license: "MIT",
  freeVerified: true,
  tags: ["roguelike"],
  stars: 100,
  downloads: 500,
  cover: { source: "fallback", url: "" },
  trust: { hostDigestPresent: true, catalogVerified: true, originFeed: "official" },
  quality: {
    score: 80,
    tier: "featured",
    breakdown: { reception: 30, maintenance: 18, docsLicense: 12, coverAssets: 6, safety: 14 },
  },
  releases: [],
  ...overrides,
});

describe("catalog helpers", () => {
  it("filters by sourceMode, tag, and query", () => {
    const games = [
      makeGame({ slug: "spd", title: "Shattered Pixel Dungeon", sourceMode: "itch_github", tags: ["roguelike"] }),
      makeGame({ slug: "unciv", title: "Unciv", sourceMode: "itch_github", tags: ["strategy"], quality: { ...makeGame({}).quality, score: 92 } }),
      makeGame({ slug: "supertux", title: "SuperTux", sourceMode: "github_oss", tags: ["platformer"] }),
    ];
    const res = filterAndSortGames(games, { query: "pixel", sourceFilter: "itch_github", tag: "roguelike", sort: "score" });
    expect(res.map((g) => g.slug)).toEqual(["spd"]);

    const sorted = filterAndSortGames(games, { query: "", sourceFilter: "all", tag: "all", sort: "score" });
    expect(sorted[0].slug).toBe("unciv");
  });

  it("maps Spanish and English tags to the 10 Xbox-style genres", () => {
    expect(GENRE_FILTERS.map((g) => g.label)).toEqual([
      "Todos",
      "Acción",
      "Plataforma",
      "RPG",
      "Carreras",
      "Simulación",
      "Peleas",
      "Estrategia",
      "Puzles",
      "Ritmo",
    ]);

    const games = [
      makeGame({ slug: "osu-lazer", tags: ["rhythm", "arcade"] }),
      makeGame({ slug: "shooter-es", tags: ["accion", "shooter"] }),
      makeGame({ slug: "supertux", tags: ["platformer", "2d"] }),
      makeGame({ slug: "plat-es", tags: ["plataforma", "metroidvania"] }),
      makeGame({ slug: "spd", tags: ["roguelike", "pixel-art"] }),
      makeGame({ slug: "supertuxkart", tags: ["racing", "3d"] }),
      makeGame({ slug: "rally-es", tags: ["carreras", "rally"] }),
      makeGame({ slug: "powder-toy", tags: ["sandbox", "physics", "simulation"] }),
      makeGame({ slug: "openra", tags: ["rts", "strategy"] }),
      makeGame({
        id: "web:conchetufight",
        slug: "conchetufight",
        title: "ConchetuFight",
        provider: "web",
        repo: undefined,
        sourceMode: "web_playable",
        playUrl: "https://conchetufight.cl/jugar/",
        repoUrl: "https://conchetufight.cl/",
        tags: ["peleas", "lucha", "arcade", "chile"],
      }),
      makeGame({ slug: "brawler-en", title: "Brawler EN", tags: ["fighting", "brawler"] }),
      makeGame({ slug: "warzone-2100", title: "Warzone 2100", tags: ["estrategia", "rts", "retro"] }),
      makeGame({ slug: "enigma", title: "Enigma", tags: ["puzle", "logica", "indie"] }),
      makeGame({ slug: "etterna", title: "Etterna", tags: ["ritmo", "accion", "musica"] }),
    ];

    expect(matchesGenre(games[2], "plataforma")).toBe(true);
    expect(matchesGenre(games[4], "rpg")).toBe(true);
    expect(matchesGenre(games[5], "carreras")).toBe(true);
    expect(matchesGenre(games[7], "simulacion")).toBe(true);
    expect(matchesGenre(games[8], "simulacion")).toBe(true);
    expect(matchesGenre(games[9], "peleas")).toBe(true);
    expect(matchesGenre(games[10], "peleas")).toBe(true);
    expect(matchesGenre(games[11], "estrategia")).toBe(true);
    expect(matchesGenre(games[8], "estrategia")).toBe(true);
    expect(matchesGenre(games[12], "puzle")).toBe(true);
    expect(matchesGenre(games[13], "ritmo")).toBe(true);
    expect(matchesGenre(games[0], "ritmo")).toBe(true);

    const peleas = filterAndSortGames(games, {
      query: "",
      sourceFilter: "all",
      genre: "peleas",
      tag: "all",
      sort: "score",
    });
    expect(peleas.map((g) => g.slug)).toEqual(["brawler-en", "conchetufight"]);

    const webOnly = filterAndSortGames(games, {
      query: "conchetu",
      sourceFilter: "web_playable",
      genre: "peleas",
      tag: "all",
      sort: "score",
    });
    expect(webOnly.map((g) => g.slug)).toEqual(["conchetufight"]);

    const counts = countGamesByGenre(games);
    expect(counts.all).toBe(14);
    expect(counts.plataforma).toBe(2);
    expect(counts.carreras).toBe(2);
    expect(counts.peleas).toBe(2);
    expect(counts.simulacion).toBe(3);
    expect(counts.rpg).toBe(1);
    expect(counts.accion).toBeGreaterThanOrEqual(3);
    expect(counts.estrategia).toBe(2);
    expect(counts.puzle).toBe(1);
    expect(counts.ritmo).toBe(2);
  });

  it("identifies safe HTTPS web_playable games cleanly", () => {
    expect(
      isWebPlayable({
        sourceMode: "web_playable",
        playUrl: "https://conchetufight.cl/jugar/",
      }),
    ).toBe(true);
    expect(
      isWebPlayable({
        sourceMode: "web_playable",
        playUrl: "http://insecure.example/play",
      }),
    ).toBe(false);
    expect(
      isWebPlayable({
        sourceMode: "github_oss",
        playUrl: "https://example.com/play",
      }),
    ).toBe(false);
  });

  it("strips official verification badge on community feeds", () => {
    const normalized = normalizeFeedGames(
      {
        schemaVersion: 1,
        feedId: "ext",
        name: "Community Feed",
        generatedAt: "2026-12-31T00:00:00Z",
        games: [makeGame({})],
      },
      false,
    );
    expect(normalized[0].trust.catalogVerified).toBe(false);
    expect(normalized[0].trust.originFeed).toBe("community");
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("—");
    expect(formatBytes(1024 * 1024 * 12)).toBe("12.0 MB");
  });
});
