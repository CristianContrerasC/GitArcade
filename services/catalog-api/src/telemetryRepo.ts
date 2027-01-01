import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type {
  AgentTelemetryEvent,
  FolderRegistry,
  FolderRegistryEntry,
  TelemetryEventType,
  TelemetrySeverity,
} from "@gitarcade/contracts";
import { RETENTION_FIVE_YEARS_DAYS } from "@gitarcade/contracts";

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value && typeof value === "object") {
    const src = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort()) {
      if (src[key] !== undefined) {
        sorted[key] = canonicalizeValue(src[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function computeTelemetryHash(event: Omit<AgentTelemetryEvent, "entryHash"> | AgentTelemetryEvent): string {
  const clone: Record<string, unknown> = { ...(event as Record<string, unknown>) };
  delete clone.entryHash;
  const canonicalJson = JSON.stringify(canonicalizeValue(clone));
  return crypto.createHash("sha256").update(canonicalJson, "utf8").digest("hex");
}

export interface TelemetryLogQuery {
  folderId?: string;
  severity?: TelemetrySeverity;
  eventType?: TelemetryEventType;
  criticalFunction?: string;
  deviationOnly?: boolean;
  since?: string;
  until?: string;
  limit?: number;
  offset?: number;
}

export interface FolderLiveStatus extends FolderRegistryEntry {
  totalEvents: number;
  criticalObservations: number;
  activeDeviations: number;
  avgRegressionRisk: number;
  lastEventAt: string | null;
  lastSummary: string | null;
  healthStatus: "healthy" | "watch" | "critical";
}

export interface TelemetryTrendReport {
  windowDays: number;
  maxRetentionDays: number;
  retentionStandard: "investment-grade-append-only-sha256";
  totalEvents: number;
  spiralRetryRatePct: number;
  activeDeviationCount: number;
  seriesByQuarter: Array<{
    quarter: string;
    events: number;
    deviations: number;
    avgRisk: number;
    avgImpact: number;
  }>;
  topCriticalFunctions: Array<{
    criticalFunction: string;
    folderId: string;
    events: number;
    deviations: number;
    avgRisk: number;
    maxRisk: number;
    avgSpiralAttempt: number;
    latestDirection: string;
  }>;
  activeDeviationAlerts: Array<{
    eventId: string;
    timestamp: string;
    folderId: string;
    criticalFunction: string;
    severity: TelemetrySeverity;
    regressionRiskScore: number;
    summary: string;
    recommendedDeviationAction: string | null;
  }>;
}

export class TelemetryRepository {
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS folder_registry (
        folder_id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        path TEXT NOT NULL UNIQUE,
        domain TEXT NOT NULL,
        criticality TEXT NOT NULL,
        owner_role TEXT NOT NULL,
        critical_functions_json TEXT NOT NULL,
        notes_file TEXT NOT NULL,
        logs_stream_dir TEXT NOT NULL,
        retention_years INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_telemetry_events (
        event_id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        retention_class TEXT NOT NULL,
        folder_id TEXT NOT NULL,
        folder_path TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_role TEXT NOT NULL,
        release_version TEXT NOT NULL,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        critical_function TEXT NOT NULL,
        summary TEXT NOT NULL,
        spiral_attempt INTEGER NOT NULL,
        regression_risk_score REAL NOT NULL,
        impact_score REAL NOT NULL,
        trend_direction TEXT NOT NULL,
        deviation_signal INTEGER NOT NULL,
        recommended_action TEXT,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tel_folder_ts
        ON agent_telemetry_events(folder_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_tel_fn_ts
        ON agent_telemetry_events(critical_function, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_tel_sev_ts
        ON agent_telemetry_events(severity, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_tel_dev_ts
        ON agent_telemetry_events(deviation_signal, timestamp DESC);
    `);
  }

  replaceFolderRegistry(registry: FolderRegistry): void {
    const insert = this.db.prepare(`
      INSERT INTO folder_registry (
        folder_id, code, path, domain, criticality, owner_role, critical_functions_json, notes_file, logs_stream_dir, retention_years
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec("DELETE FROM folder_registry");
      for (const f of registry.folders) {
        insert.run(
          f.folderId,
          f.code,
          f.path,
          f.domain,
          f.criticality,
          f.ownerRole,
          JSON.stringify(f.criticalFunctions),
          f.notesFile,
          f.logsStreamDir,
          f.retentionYears,
        );
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  purgeExpired(nowIso = new Date().toISOString()): number {
    const res = this.db.prepare("DELETE FROM agent_telemetry_events WHERE expires_at < ?").run(nowIso);
    return Number(res.changes ?? 0);
  }

  insertEvent(ev: AgentTelemetryEvent): { inserted: boolean } {
    if (ev.schemaVersion !== 1 || ev.retentionClass !== "investment_5y") {
      throw new Error("INVALID_TELEMETRY: schemaVersion=1 and retentionClass='investment_5y' required");
    }
    const recomputed = computeTelemetryHash(ev);
    if (recomputed !== ev.entryHash) {
      throw new Error(`HASH_MISMATCH: entryHash verification failed for ${ev.eventId}`);
    }
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO agent_telemetry_events (
        event_id, timestamp, expires_at, retention_class, folder_id, folder_path,
        agent_id, agent_role, release_version, event_type, severity, critical_function,
        summary, spiral_attempt, regression_risk_score, impact_score, trend_direction,
        deviation_signal, recommended_action, prev_hash, entry_hash, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const res = stmt.run(
      ev.eventId,
      ev.timestamp,
      ev.expiresAt,
      ev.retentionClass,
      ev.folderId,
      ev.folderPath,
      ev.agentId,
      ev.agentRole,
      ev.releaseVersion,
      ev.eventType,
      ev.severity,
      ev.criticalFunction,
      ev.summary,
      ev.metrics.spiralAttempt,
      ev.metrics.regressionRiskScore,
      ev.metrics.impactScore,
      ev.trend.direction,
      ev.trend.deviationSignal ? 1 : 0,
      ev.trend.recommendedDeviationAction ?? null,
      ev.prevHash,
      ev.entryHash,
      JSON.stringify(ev),
    );
    return { inserted: Number(res.changes ?? 0) > 0 };
  }

  seedFromDisk(repoRoot: string): { folders: number; events: number } {
    const indexPath = path.join(repoRoot, "telemetry", "folder-index.json");
    let foldersCount = 0;
    let eventsCount = 0;

    if (fs.existsSync(indexPath)) {
      const registry = JSON.parse(fs.readFileSync(indexPath, "utf8")) as FolderRegistry;
      this.replaceFolderRegistry(registry);
      foldersCount = registry.folders.length;
    }

    const streamsDir = path.join(repoRoot, "telemetry", "streams");
    if (fs.existsSync(streamsDir)) {
      const files = fs
        .readdirSync(streamsDir)
        .filter((f) => f.endsWith(".jsonl"))
        .sort();
      for (const file of files) {
        const lines = fs
          .readFileSync(path.join(streamsDir, file), "utf8")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        for (const line of lines) {
          const ev = JSON.parse(line) as AgentTelemetryEvent;
          if (this.insertEvent(ev).inserted) {
            eventsCount += 1;
          }
        }
      }
    }
    this.purgeExpired();
    return { folders: foldersCount, events: eventsCount };
  }

  listFoldersWithLiveStatus(): FolderLiveStatus[] {
    const folders = this.db
      .prepare("SELECT * FROM folder_registry ORDER BY folder_id ASC")
      .all() as Array<{
      folder_id: string;
      code: string;
      path: string;
      domain: string;
      criticality: "critical" | "high" | "standard";
      owner_role: string;
      critical_functions_json: string;
      notes_file: "PROJECT_NOTES.md";
      logs_stream_dir: "telemetry/streams";
      retention_years: 5;
    }>;

    const statsStmt = this.db.prepare(`
      SELECT
        COUNT(*) AS totalEvents,
        SUM(CASE WHEN severity = 'critical' OR event_type = 'critical_observation' THEN 1 ELSE 0 END) AS criticalObs,
        SUM(CASE WHEN deviation_signal = 1 THEN 1 ELSE 0 END) AS activeDev,
        COALESCE(AVG(regression_risk_score), 0) AS avgRisk
      FROM agent_telemetry_events
      WHERE folder_id = ?
    `);
    const lastStmt = this.db.prepare(`
      SELECT timestamp, summary FROM agent_telemetry_events
      WHERE folder_id = ?
      ORDER BY timestamp DESC
      LIMIT 1
    `);

    return folders.map((f) => {
      const agg = statsStmt.get(f.folder_id) as {
        totalEvents: number;
        criticalObs: number | null;
        activeDev: number | null;
        avgRisk: number;
      };
      const last = lastStmt.get(f.folder_id) as { timestamp: string; summary: string } | undefined;
      const activeDeviations = Number(agg.activeDev ?? 0);
      const criticalObservations = Number(agg.criticalObs ?? 0);
      const avgRegressionRisk = Math.round(Number(agg.avgRisk ?? 0) * 10) / 10;

      let healthStatus: "healthy" | "watch" | "critical" = "healthy";
      if (activeDeviations > 0 && avgRegressionRisk >= 45) {
        healthStatus = "critical";
      } else if (activeDeviations > 0 || criticalObservations > 0 || avgRegressionRisk >= 30) {
        healthStatus = "watch";
      }

      return {
        folderId: f.folder_id,
        code: f.code,
        path: f.path,
        domain: f.domain,
        criticality: f.criticality,
        ownerRole: f.owner_role,
        criticalFunctions: JSON.parse(f.critical_functions_json) as string[],
        notesFile: f.notes_file,
        logsStreamDir: f.logs_stream_dir,
        retentionYears: f.retention_years,
        totalEvents: Number(agg.totalEvents ?? 0),
        criticalObservations,
        activeDeviations,
        avgRegressionRisk,
        lastEventAt: last?.timestamp ?? null,
        lastSummary: last?.summary ?? null,
        healthStatus,
      };
    });
  }

  queryLogs(query: TelemetryLogQuery): {
    total: number;
    limit: number;
    offset: number;
    retentionDays: number;
    items: AgentTelemetryEvent[];
  } {
    const defaultSince = new Date(Date.now() - RETENTION_FIVE_YEARS_DAYS * 86_400_000).toISOString();
    const where: string[] = ["timestamp >= ?"];
    const params: Array<string | number> = [query.since ?? defaultSince];

    if (query.until) {
      where.push("timestamp <= ?");
      params.push(query.until);
    }
    if (query.folderId) {
      where.push("folder_id = ?");
      params.push(query.folderId);
    }
    if (query.severity) {
      where.push("severity = ?");
      params.push(query.severity);
    }
    if (query.eventType) {
      where.push("event_type = ?");
      params.push(query.eventType);
    }
    if (query.criticalFunction) {
      where.push("critical_function = ?");
      params.push(query.criticalFunction);
    }
    if (query.deviationOnly) {
      where.push("deviation_signal = 1");
    }

    const whereSql = `WHERE ${where.join(" AND ")}`;
    const limit = Math.max(1, Math.min(200, Math.floor(query.limit ?? 50)));
    const offset = Math.max(0, Math.floor(query.offset ?? 0));

    const cntRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM agent_telemetry_events ${whereSql}`)
      .get(...params) as { cnt: number };

    const rows = this.db
      .prepare(
        `SELECT payload_json FROM agent_telemetry_events ${whereSql} ORDER BY timestamp DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as Array<{ payload_json: string }>;

    return {
      total: Number(cntRow.cnt ?? 0),
      limit,
      offset,
      retentionDays: RETENTION_FIVE_YEARS_DAYS,
      items: rows.map((r) => JSON.parse(r.payload_json) as AgentTelemetryEvent),
    };
  }

  computeTrends(requestedDays: number = RETENTION_FIVE_YEARS_DAYS): TelemetryTrendReport {
    const windowDays = Math.max(1, Math.min(RETENTION_FIVE_YEARS_DAYS, Math.floor(requestedDays)));
    const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();

    const rows = this.db
      .prepare(`
        SELECT
          event_id, timestamp, folder_id, critical_function, severity,
          spiral_attempt, regression_risk_score, impact_score,
          trend_direction, deviation_signal, summary, recommended_action
        FROM agent_telemetry_events
        WHERE timestamp >= ?
        ORDER BY timestamp ASC
      `)
      .all(since) as Array<{
      event_id: string;
      timestamp: string;
      folder_id: string;
      critical_function: string;
      severity: TelemetrySeverity;
      spiral_attempt: number;
      regression_risk_score: number;
      impact_score: number;
      trend_direction: string;
      deviation_signal: number;
      summary: string;
      recommended_action: string | null;
    }>;

    const totalEvents = rows.length;
    const retries = rows.filter((r) => r.spiral_attempt > 1).length;
    const spiralRetryRatePct = totalEvents > 0 ? Math.round((retries / totalEvents) * 1000) / 10 : 0;

    const qMap = new Map<string, { events: number; deviations: number; riskSum: number; impactSum: number }>();
    const fnMap = new Map<
      string,
      {
        folderId: string;
        events: number;
        deviations: number;
        riskSum: number;
        maxRisk: number;
        attemptSum: number;
        latestDirection: string;
      }
    >();

    for (const r of rows) {
      const d = new Date(r.timestamp);
      const qKey = `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
      const qCur = qMap.get(qKey) ?? { events: 0, deviations: 0, riskSum: 0, impactSum: 0 };
      qCur.events += 1;
      if (r.deviation_signal === 1) qCur.deviations += 1;
      qCur.riskSum += r.regression_risk_score;
      qCur.impactSum += r.impact_score;
      qMap.set(qKey, qCur);

      const fnKey = `${r.folder_id}::${r.critical_function}`;
      const fnCur = fnMap.get(fnKey) ?? {
        folderId: r.folder_id,
        events: 0,
        deviations: 0,
        riskSum: 0,
        maxRisk: 0,
        attemptSum: 0,
        latestDirection: r.trend_direction,
      };
      fnCur.events += 1;
      if (r.deviation_signal === 1) fnCur.deviations += 1;
      fnCur.riskSum += r.regression_risk_score;
      fnCur.maxRisk = Math.max(fnCur.maxRisk, r.regression_risk_score);
      fnCur.attemptSum += r.spiral_attempt;
      fnCur.latestDirection = r.trend_direction;
      fnMap.set(fnKey, fnCur);
    }

    const seriesByQuarter = [...qMap.entries()].map(([quarter, v]) => ({
      quarter,
      events: v.events,
      deviations: v.deviations,
      avgRisk: Math.round((v.riskSum / v.events) * 10) / 10,
      avgImpact: Math.round((v.impactSum / v.events) * 10) / 10,
    }));

    const topCriticalFunctions = [...fnMap.entries()]
      .map(([key, v]) => ({
        criticalFunction: key.split("::")[1],
        folderId: v.folderId,
        events: v.events,
        deviations: v.deviations,
        avgRisk: Math.round((v.riskSum / v.events) * 10) / 10,
        maxRisk: v.maxRisk,
        avgSpiralAttempt: Math.round((v.attemptSum / v.events) * 100) / 100,
        latestDirection: v.latestDirection,
      }))
      .sort((a, b) => b.avgRisk - a.avgRisk || b.deviations - a.deviations)
      .slice(0, 15);

    const activeDeviationAlerts = rows
      .filter((r) => r.deviation_signal === 1)
      .reverse()
      .map((r) => ({
        eventId: r.event_id,
        timestamp: r.timestamp,
        folderId: r.folder_id,
        criticalFunction: r.critical_function,
        severity: r.severity,
        regressionRiskScore: r.regression_risk_score,
        summary: r.summary,
        recommendedDeviationAction: r.recommended_action,
      }));

    return {
      windowDays,
      maxRetentionDays: RETENTION_FIVE_YEARS_DAYS,
      retentionStandard: "investment-grade-append-only-sha256",
      totalEvents,
      spiralRetryRatePct,
      activeDeviationCount: activeDeviationAlerts.length,
      seriesByQuarter,
      topCriticalFunctions,
      activeDeviationAlerts,
    };
  }
}
