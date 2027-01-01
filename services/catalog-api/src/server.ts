import crypto from "node:crypto";
import http from "node:http";
import type {
  AgentTelemetryEvent,
  CatalogFeed,
  QualityTier,
  SourceMode,
  TelemetryEventType,
  TelemetrySeverity,
} from "@gitarcade/contracts";
import type { GameRepository } from "./db.js";
import type { TelemetryRepository } from "./telemetryRepo.js";

const MAX_INGEST_BYTES = 10 * 1024 * 1024;

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(payload);
}

function constantTimeBearerMatch(authHeader: string | undefined, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authHeader.slice("Bearer ".length).trim(), "utf8");
  const expected = Buffer.from(expectedSecret, "utf8");
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

function readBodyWithLimit(req: http.IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export interface ServerOptions {
  repo: GameRepository;
  telemetry?: TelemetryRepository;
  ingestSecret?: string;
  corsOrigin?: string;
}

export function createCatalogServer(options: ServerOptions): http.Server {
  const corsOrigin = options.corsOrigin ?? "http://localhost:1420";
  const sseClients = new Set<http.ServerResponse>();

  const broadcastTelemetry = (event: AgentTelemetryEvent) => {
    const payload = `event: telemetry\ndata: ${JSON.stringify(event)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  return http.createServer(async (req, res) => {
    try {
      const origin = req.headers.origin;
      const corsHeaders: Record<string, string> =
        origin && (origin === corsOrigin || origin === "tauri://localhost" || origin === "http://tauri.localhost")
          ? {
              "Access-Control-Allow-Origin": origin,
              "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
              "Access-Control-Allow-Headers": "Content-Type, Authorization, If-None-Match",
            }
          : {};

      if (req.method === "OPTIONS") {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }

      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname;

      if (req.method === "GET" && pathname === "/v1/health") {
        sendJson(res, 200, { status: "ok", service: "gitarcade-catalog-api" }, corsHeaders);
        return;
      }

      if (req.method === "GET" && pathname === "/v1/stats") {
        sendJson(res, 200, options.repo.getStats(), corsHeaders);
        return;
      }

      if (options.telemetry && req.method === "GET" && pathname === "/v1/telemetry/folders") {
        sendJson(res, 200, { folders: options.telemetry.listFoldersWithLiveStatus() }, corsHeaders);
        return;
      }

      if (options.telemetry && req.method === "GET" && pathname === "/v1/telemetry/logs") {
        const limitRaw = url.searchParams.get("limit");
        const offsetRaw = url.searchParams.get("offset");
        const page = options.telemetry.queryLogs({
          folderId: url.searchParams.get("folderId") ?? undefined,
          severity: (url.searchParams.get("severity") as TelemetrySeverity | null) ?? undefined,
          eventType: (url.searchParams.get("eventType") as TelemetryEventType | null) ?? undefined,
          criticalFunction: url.searchParams.get("criticalFunction") ?? undefined,
          deviationOnly: url.searchParams.get("deviationOnly") === "true",
          since: url.searchParams.get("since") ?? undefined,
          until: url.searchParams.get("until") ?? undefined,
          limit: limitRaw !== null ? Number(limitRaw) : 50,
          offset: offsetRaw !== null ? Number(offsetRaw) : 0,
        });
        sendJson(res, 200, page, corsHeaders);
        return;
      }

      if (options.telemetry && req.method === "GET" && pathname === "/v1/telemetry/trends") {
        const windowDaysRaw = url.searchParams.get("windowDays");
        const report = options.telemetry.computeTrends(
          windowDaysRaw !== null ? Number(windowDaysRaw) : undefined,
        );
        sendJson(res, 200, report, corsHeaders);
        return;
      }

      if (options.telemetry && req.method === "GET" && pathname === "/v1/telemetry/stream") {
        res.writeHead(200, {
          ...corsHeaders,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        });
        const snapshot = {
          folders: options.telemetry.listFoldersWithLiveStatus(),
          trends: options.telemetry.computeTrends(1825),
        };
        res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
        sseClients.add(res);
        req.on("close", () => {
          sseClients.delete(res);
        });
        return;
      }

      if (options.telemetry && req.method === "POST" && pathname === "/v1/telemetry/events") {
        if (!options.ingestSecret) {
          sendJson(res, 503, { error: "Telemetry ingest disabled (missing INGEST_SECRET)" }, corsHeaders);
          return;
        }
        if (!constantTimeBearerMatch(req.headers.authorization, options.ingestSecret)) {
          sendJson(res, 401, { error: "Unauthorized" }, corsHeaders);
          return;
        }
        const raw = await readBodyWithLimit(req, MAX_INGEST_BYTES);
        const event = JSON.parse(raw) as AgentTelemetryEvent;
        const result = options.telemetry.insertEvent(event);
        if (result.inserted) {
          broadcastTelemetry(event);
        }
        sendJson(res, 200, { ok: true, eventId: event.eventId, inserted: result.inserted }, corsHeaders);
        return;
      }

      if (req.method === "GET" && pathname === "/v1/games") {
        const minScoreRaw = url.searchParams.get("minScore");
        const limitRaw = url.searchParams.get("limit");
        const offsetRaw = url.searchParams.get("offset");
        const page = options.repo.searchGames({
          q: url.searchParams.get("q") ?? undefined,
          tag: url.searchParams.get("tag") ?? undefined,
          sourceMode: (url.searchParams.get("sourceMode") as SourceMode | null) ?? undefined,
          tier: (url.searchParams.get("tier") as QualityTier | null) ?? undefined,
          minScore: minScoreRaw !== null ? Number(minScoreRaw) : undefined,
          sort: (url.searchParams.get("sort") as "score" | "stars" | "downloads" | "updated" | "title" | null) ?? "score",
          limit: limitRaw !== null ? Number(limitRaw) : 24,
          offset: offsetRaw !== null ? Number(offsetRaw) : 0,
        });
        sendJson(res, 200, page, {
          ...corsHeaders,
          "Cache-Control": "public, max-age=60",
        });
        return;
      }

      const manifestMatch = /^\/v1\/games\/([a-z0-9-]+)\/manifest$/.exec(pathname);
      if (req.method === "GET" && manifestMatch) {
        const result = options.repo.getGameBySlug(manifestMatch[1]);
        if (!result) {
          sendJson(res, 404, { error: "Game not found" }, corsHeaders);
          return;
        }
        if (req.headers["if-none-match"] === result.etag) {
          res.writeHead(304, { ...corsHeaders, ETag: result.etag });
          res.end();
          return;
        }
        sendJson(res, 200, result.game, {
          ...corsHeaders,
          ETag: result.etag,
          "Cache-Control": "public, max-age=300",
        });
        return;
      }

      const gameMatch = /^\/v1\/games\/([a-z0-9-]+)$/.exec(pathname);
      if (req.method === "GET" && gameMatch) {
        const result = options.repo.getGameBySlug(gameMatch[1]);
        if (!result) {
          sendJson(res, 404, { error: "Game not found" }, corsHeaders);
          return;
        }
        sendJson(res, 200, result.game, { ...corsHeaders, ETag: result.etag });
        return;
      }

      if (req.method === "POST" && pathname === "/v1/internal/ingest") {
        if (!options.ingestSecret) {
          sendJson(res, 503, { error: "Ingest endpoint disabled (missing INGEST_SECRET)" }, corsHeaders);
          return;
        }
        if (!constantTimeBearerMatch(req.headers.authorization, options.ingestSecret)) {
          sendJson(res, 401, { error: "Unauthorized" }, corsHeaders);
          return;
        }
        const raw = await readBodyWithLimit(req, MAX_INGEST_BYTES);
        const feed = JSON.parse(raw) as CatalogFeed;
        if (feed?.schemaVersion !== 1 || !Array.isArray(feed?.games)) {
          sendJson(res, 400, { error: "Invalid catalog feed payload" }, corsHeaders);
          return;
        }
        options.repo.replaceCatalog(feed);
        sendJson(res, 200, { ok: true, ingested: feed.games.length }, corsHeaders);
        return;
      }

      sendJson(res, 404, { error: "Not found" }, corsHeaders);
    } catch (err) {
      if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
        sendJson(res, 413, { error: "Payload too large" });
        return;
      }
      if (err instanceof SyntaxError) {
        sendJson(res, 400, { error: "Invalid JSON" });
        return;
      }
      console.error(err);
      sendJson(res, 500, { error: "Internal server error" });
    }
  });
}
