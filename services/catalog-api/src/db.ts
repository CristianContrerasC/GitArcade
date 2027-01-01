import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { CatalogFeed, CatalogGame, QualityTier, SourceMode } from "@gitarcade/contracts";

export interface GameQuery {
  q?: string;
  tag?: string;
  sourceMode?: SourceMode;
  tier?: QualityTier;
  minScore?: number;
  sort?: "score" | "stars" | "downloads" | "updated" | "title";
  limit?: number;
  offset?: number;
}

export interface GamePage {
  total: number;
  limit: number;
  offset: number;
  items: CatalogGame[];
}

export interface CatalogStats {
  totalGames: number;
  featuredCount: number;
  verifiedCount: number;
  itchGithubCount: number;
  averageScore: number;
  lastGeneratedAt: string | null;
}

export interface GameRepository {
  replaceCatalog(feed: CatalogFeed): void;
  searchGames(query: GameQuery): GamePage;
  getGameBySlug(slug: string): { game: CatalogGame; etag: string } | null;
  getStats(): CatalogStats;
  close(): void;
}

function sanitizeFtsQuery(input: string): string {
  const tokens = input
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^A-Za-z0-9_-]/g, ""))
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t}"*`).join(" AND ");
}

export class SqliteGameRepository implements GameRepository {
  readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS games (
        slug TEXT PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        source_mode TEXT NOT NULL,
        tier TEXT NOT NULL,
        score REAL NOT NULL,
        stars INTEGER NOT NULL,
        downloads INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        etag TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS games_fts USING fts5(
        slug UNINDEXED,
        title,
        summary,
        tags
      );
    `);
  }

  replaceCatalog(feed: CatalogFeed): void {
    const insertGame = this.db.prepare(`
      INSERT INTO games (
        slug, id, title, summary, source_mode, tier, score, stars, downloads, updated_at, tags_json, payload_json, etag
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFts = this.db.prepare(`
      INSERT INTO games_fts (slug, title, summary, tags) VALUES (?, ?, ?, ?)
    `);
    const upsertMeta = this.db.prepare(`
      INSERT INTO meta (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec("DELETE FROM games_fts; DELETE FROM games;");
      for (const game of feed.games) {
        const payload = JSON.stringify(game);
        const etag = `"${crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16)}"`;
        const latestDate = game.releases[0]?.releasedAt ?? feed.generatedAt;
        insertGame.run(
          game.slug,
          game.id,
          game.title,
          game.summary,
          game.sourceMode,
          game.quality.tier,
          game.quality.score,
          game.stars ?? 0,
          game.downloads ?? 0,
          latestDate,
          JSON.stringify(game.tags),
          payload,
          etag,
        );
        insertFts.run(game.slug, game.title, game.summary, game.tags.join(" "));
      }
      upsertMeta.run("lastGeneratedAt", feed.generatedAt);
      upsertMeta.run("feedId", feed.feedId);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  searchGames(query: GameQuery): GamePage {
    const where: string[] = ["g.tier != 'quarantine'"];
    const params: Array<string | number> = [];

    const ftsQuery = query.q ? sanitizeFtsQuery(query.q) : "";
    let joinFts = "";
    if (ftsQuery) {
      joinFts = "JOIN games_fts f ON f.slug = g.slug";
      where.push("games_fts MATCH ?");
      params.push(ftsQuery);
    }

    if (query.tag) {
      where.push("EXISTS (SELECT 1 FROM json_each(g.tags_json) WHERE value = ?)");
      params.push(query.tag.toLowerCase());
    }
    if (query.sourceMode) {
      where.push("g.source_mode = ?");
      params.push(query.sourceMode);
    }
    if (query.tier) {
      where.push("g.tier = ?");
      params.push(query.tier);
    }
    if (typeof query.minScore === "number" && Number.isFinite(query.minScore)) {
      where.push("g.score >= ?");
      params.push(query.minScore);
    }

    const orderMap: Record<string, string> = {
      score: "g.score DESC, g.title ASC",
      stars: "g.stars DESC, g.score DESC",
      downloads: "g.downloads DESC, g.score DESC",
      updated: "g.updated_at DESC, g.score DESC",
      title: "g.title COLLATE NOCASE ASC",
    };
    const orderBy = orderMap[query.sort ?? "score"] ?? orderMap.score;
    const limit = Math.max(1, Math.min(100, Math.floor(query.limit ?? 24)));
    const offset = Math.max(0, Math.floor(query.offset ?? 0));
    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM games g ${joinFts} ${whereSql}`)
      .get(...params) as { cnt: number };

    const rows = this.db
      .prepare(
        `SELECT g.payload_json FROM games g ${joinFts} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as Array<{ payload_json: string }>;

    return {
      total: Number(countRow?.cnt ?? 0),
      limit,
      offset,
      items: rows.map((r) => JSON.parse(r.payload_json) as CatalogGame),
    };
  }

  getGameBySlug(slug: string): { game: CatalogGame; etag: string } | null {
    const row = this.db
      .prepare("SELECT payload_json, etag FROM games WHERE slug = ?")
      .get(slug) as { payload_json: string; etag: string } | undefined;
    if (!row) return null;
    return { game: JSON.parse(row.payload_json) as CatalogGame, etag: row.etag };
  }

  getStats(): CatalogStats {
    const row = this.db
      .prepare(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN tier = 'featured' THEN 1 ELSE 0 END) AS featured,
          SUM(CASE WHEN tier = 'verified' THEN 1 ELSE 0 END) AS verified,
          SUM(CASE WHEN source_mode = 'itch_github' THEN 1 ELSE 0 END) AS itch,
          COALESCE(AVG(score), 0) AS avgScore
        FROM games
        WHERE tier != 'quarantine'
      `)
      .get() as {
      total: number;
      featured: number | null;
      verified: number | null;
      itch: number | null;
      avgScore: number;
    };
    const meta = this.db
      .prepare("SELECT value FROM meta WHERE key = 'lastGeneratedAt'")
      .get() as { value: string } | undefined;

    return {
      totalGames: Number(row.total ?? 0),
      featuredCount: Number(row.featured ?? 0),
      verifiedCount: Number(row.verified ?? 0),
      itchGithubCount: Number(row.itch ?? 0),
      averageScore: Math.round(Number(row.avgScore ?? 0) * 10) / 10,
      lastGeneratedAt: meta?.value ?? null,
    };
  }

  close(): void {
    this.db.close();
  }
}
