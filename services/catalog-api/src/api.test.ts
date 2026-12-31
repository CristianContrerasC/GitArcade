import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { CatalogFeed } from "@gitarcade/contracts";
import { SqliteGameRepository } from "./db.js";
import { createCatalogServer } from "./server.js";

const SAMPLE_FEED: CatalogFeed = {
  schemaVersion: 1,
  feedId: "official",
  name: "GitArcade Test Feed",
  generatedAt: "2026-12-31T12:00:00Z",
  games: [
    {
      id: "github:00-Evan/shattered-pixel-dungeon",
      slug: "shattered-pixel-dungeon",
      provider: "github",
      repo: "00-Evan/shattered-pixel-dungeon",
      title: "Shattered Pixel Dungeon",
      summary: "Traditional roguelike dungeon crawler with pixel art.",
      sourceMode: "itch_github",
      itchUrl: "https://shattered-pixel.itch.io/shattered-pixel-dungeon",
      repoUrl: "https://github.com/00-Evan/shattered-pixel-dungeon",
      license: "GPL-3.0",
      freeVerified: true,
      tags: ["roguelike", "pixel-art"],
      stars: 7034,
      downloads: 500000,
      cover: { source: "fallback", url: "" },
      trust: { hostDigestPresent: true, catalogVerified: true, originFeed: "official" },
      quality: {
        score: 88,
        tier: "featured",
        breakdown: { reception: 34, maintenance: 19, docsLicense: 15, coverAssets: 5, safety: 15 },
      },
      releases: [
        {
          version: "v4.0.4",
          releasedAt: "2026-12-01T00:00:00Z",
          prerelease: false,
          assets: [
            {
              name: "ShatteredPD-v4.0.4-Windows.zip",
              url: "https://github.com/00-Evan/shattered-pixel-dungeon/releases/download/v4.0.4/ShatteredPD-v4.0.4-Windows.zip",
              size: 108805052,
              sha256: "5".repeat(64),
              os: "windows",
              architecture: "x64",
              format: "zip",
            },
          ],
        },
      ],
    },
    {
      id: "github:yairm210/Unciv",
      slug: "unciv",
      provider: "github",
      repo: "yairm210/Unciv",
      title: "Unciv",
      summary: "Open-source 4X civilization strategy game.",
      sourceMode: "itch_github",
      itchUrl: "https://yairm210.itch.io/unciv",
      repoUrl: "https://github.com/yairm210/Unciv",
      license: "MPL-2.0",
      freeVerified: true,
      tags: ["strategy", "4x"],
      stars: 11795,
      downloads: 800000,
      cover: { source: "fallback", url: "" },
      trust: { hostDigestPresent: true, catalogVerified: true, originFeed: "official" },
      quality: {
        score: 91,
        tier: "featured",
        breakdown: { reception: 37, maintenance: 19, docsLicense: 15, coverAssets: 5, safety: 15 },
      },
      releases: [],
    },
  ],
};

test("SQLite FTS5 search, ETag manifest, stats, and authenticated ingest", async () => {
  const repo = new SqliteGameRepository(":memory:");
  const server = createCatalogServer({ repo, ingestSecret: "test-secret-123" });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    // Reject unauthorized ingest
    const unauth = await fetch(`${base}/v1/internal/ingest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(SAMPLE_FEED),
    });
    assert.equal(unauth.status, 401);

    // Accept valid ingest
    const auth = await fetch(`${base}/v1/internal/ingest`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-secret-123",
      },
      body: JSON.stringify(SAMPLE_FEED),
    });
    assert.equal(auth.status, 200);
    assert.deepEqual(await auth.json(), { ok: true, ingested: 2 });

    // FTS5 search
    const search = await fetch(`${base}/v1/games?q=roguelike`);
    assert.equal(search.status, 200);
    const page = (await search.json()) as { total: number; items: Array<{ slug: string }> };
    assert.equal(page.total, 1);
    assert.equal(page.items[0].slug, "shattered-pixel-dungeon");

    // Tag filter + sorting
    const byTag = await fetch(`${base}/v1/games?tag=4x`);
    const tagPage = (await byTag.json()) as { total: number; items: Array<{ slug: string }> };
    assert.equal(tagPage.total, 1);
    assert.equal(tagPage.items[0].slug, "unciv");

    // Manifest ETag + 304
    const manifest = await fetch(`${base}/v1/games/shattered-pixel-dungeon/manifest`);
    assert.equal(manifest.status, 200);
    const etag = manifest.headers.get("etag");
    assert.ok(etag);
    const notMod = await fetch(`${base}/v1/games/shattered-pixel-dungeon/manifest`, {
      headers: { "If-None-Match": etag },
    });
    assert.equal(notMod.status, 304);

    // Stats
    const stats = (await (await fetch(`${base}/v1/stats`)).json()) as { totalGames: number; featuredCount: number };
    assert.equal(stats.totalGames, 2);
    assert.equal(stats.featuredCount, 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    repo.close();
  }
});
