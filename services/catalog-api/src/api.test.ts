import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { AgentTelemetryEvent, CatalogFeed, FolderRegistry } from "@gitarcade/contracts";
import { SqliteGameRepository } from "./db.js";
import { createCatalogServer } from "./server.js";
import { TelemetryRepository, computeTelemetryHash } from "./telemetryRepo.js";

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

test("real-time telemetry API: indexed folders, 5y trends, deviation filter and SSE push", async () => {
  const repo = new SqliteGameRepository(":memory:");
  const telemetry = new TelemetryRepository(repo.db);
  const registry: FolderRegistry = {
    schemaVersion: 1,
    policy: {
      idPattern: "^GA-DOM-[0-9]{3}$",
      retentionYears: 5,
      retentionDays: 1825,
      retentionStandard: "investment-grade-append-only-sha256",
      noFixLogsInNotes: true,
      notesFile: "PROJECT_NOTES.md",
      logsStreamDir: "telemetry/streams",
    },
    folders: [
      {
        folderId: "GA-DOM-006",
        code: "DESKTOP-UI",
        path: "apps/desktop/src",
        domain: "Interfaz React",
        criticality: "high",
        ownerRole: "cliente-ui",
        criticalFunctions: ["hero-spotlight-cls"],
        notesFile: "PROJECT_NOTES.md",
        logsStreamDir: "telemetry/streams",
        retentionYears: 5,
      },
    ],
  };
  telemetry.replaceFolderRegistry(registry);

  const server = createCatalogServer({ repo, telemetry, ingestSecret: "tel-secret" });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const controller = new AbortController();
  try {
    // Open SSE stream
    const sseRes = await fetch(`${base}/v1/telemetry/stream`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers.get("content-type")?.includes("text/event-stream"));
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();

    const firstChunk = decoder.decode((await reader.read()).value);
    assert.ok(firstChunk.includes("event: snapshot"));

    // Build and ingest a live deviation event
    const eventBase: Omit<AgentTelemetryEvent, "entryHash"> = {
      eventId: "EVT-20270101-LIVE01",
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1825 * 86_400_000).toISOString(),
      retentionClass: "investment_5y",
      folderId: "GA-DOM-006",
      folderPath: "apps/desktop/src",
      agentId: "bee-qa",
      agentRole: "cliente-ui",
      releaseVersion: "0.2.4",
      eventType: "critical_observation",
      severity: "warning",
      criticalFunction: "hero-spotlight-cls",
      summary: "Alerta temprana de CLS simulada para verificar push SSE en tiempo real.",
      metrics: { spiralAttempt: 2, regressionRiskScore: 68, impactScore: 82 },
      trend: {
        direction: "critical_drift",
        deviationSignal: true,
        recommendedDeviationAction: "Mantener altura fija del Hero y desacoplar el fondo global.",
      },
      tags: ["cls", "sse"],
      prevHash: "GENESIS",
    };
    const event: AgentTelemetryEvent = { ...eventBase, entryHash: computeTelemetryHash(eventBase) };

    const ingestRes = await fetch(`${base}/v1/telemetry/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tel-secret",
      },
      body: JSON.stringify(event),
    });
    assert.equal(ingestRes.status, 200);

    // Expect live SSE push
    const liveChunk = decoder.decode((await reader.read()).value);
    assert.ok(liveChunk.includes("event: telemetry"));
    assert.ok(liveChunk.includes("EVT-20270101-LIVE01"));

    // Verify folders, logs, and 5-year trends endpoints
    const foldersBody = (await (await fetch(`${base}/v1/telemetry/folders`)).json()) as {
      folders: Array<{ folderId: string; activeDeviations: number; healthStatus: string }>;
    };
    assert.equal(foldersBody.folders[0].folderId, "GA-DOM-006");
    assert.equal(foldersBody.folders[0].activeDeviations, 1);
    assert.equal(foldersBody.folders[0].healthStatus, "critical");

    const logsBody = (await (await fetch(`${base}/v1/telemetry/logs?deviationOnly=true`)).json()) as {
      total: number;
      retentionDays: number;
      items: AgentTelemetryEvent[];
    };
    assert.equal(logsBody.total, 1);
    assert.equal(logsBody.retentionDays, 1825);
    assert.equal(logsBody.items[0].eventId, "EVT-20270101-LIVE01");

    const trendsBody = (await (await fetch(`${base}/v1/telemetry/trends?windowDays=1825`)).json()) as {
      windowDays: number;
      activeDeviationCount: number;
      spiralRetryRatePct: number;
    };
    assert.equal(trendsBody.windowDays, 1825);
    assert.equal(trendsBody.activeDeviationCount, 1);
    assert.equal(trendsBody.spiralRetryRatePct, 100);
  } finally {
    controller.abort();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    repo.close();
  }
});
