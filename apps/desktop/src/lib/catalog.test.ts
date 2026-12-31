import { describe, expect, it } from "vitest";
import type { CatalogGame } from "@gitarcade/contracts";
import { filterAndSortGames, formatBytes, normalizeFeedGames } from "./catalog";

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
