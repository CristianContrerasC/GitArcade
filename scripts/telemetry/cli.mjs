import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const indexPath = path.join(repoRoot, "telemetry", "folder-index.json");
const streamsDir = path.join(repoRoot, "telemetry", "streams");
const RETENTION_DAYS = 1825;

function canonicalizeValue(value) {
  if (Array.isArray(value)) return value.map((item) => canonicalizeValue(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalizeValue(value[key]);
    }
    return out;
  }
  return value;
}

export function computeTelemetryHash(eventWithoutEntryHash) {
  const clone = { ...eventWithoutEntryHash };
  delete clone.entryHash;
  const canonicalJson = JSON.stringify(canonicalizeValue(clone));
  return crypto.createHash("sha256").update(canonicalJson, "utf8").digest("hex");
}

function quarterFileFor(isoTimestamp) {
  const d = new Date(isoTimestamp);
  const year = d.getUTCFullYear();
  const quarter = Math.floor(d.getUTCMonth() / 3) + 1;
  return `${year}-Q${quarter}.jsonl`;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

function loadRegistry() {
  return JSON.parse(fs.readFileSync(indexPath, "utf8"));
}

function readStreamEvents(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function runLog(args) {
  const registry = loadRegistry();
  let folder = registry.folders.find((f) => f.folderId === args.folder);
  if (!folder && typeof args.path === "string") {
    const norm = args.path.replace(/\\/g, "/").replace(/\/$/, "") || ".";
    folder = registry.folders.find((f) => f.path === norm);
  }
  if (!folder) {
    throw new Error(`Invalid or missing --folder (${args.folder}). Expected GA-DOM-000..GA-DOM-008.`);
  }

  const timestamp = typeof args.timestamp === "string" ? new Date(args.timestamp).toISOString() : new Date().toISOString();
  const expiresAt = new Date(Date.parse(timestamp) + RETENTION_DAYS * 86_400_000).toISOString();
  const dayStamp = timestamp.slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();

  const fileName = quarterFileFor(timestamp);
  fs.mkdirSync(streamsDir, { recursive: true });
  const targetFile = path.join(streamsDir, fileName);
  const existing = readStreamEvents(targetFile);
  const prevHash = existing.length > 0 ? existing[existing.length - 1].entryHash : "GENESIS";

  const metrics = {
    spiralAttempt: Number(args.attempt ?? 1),
    regressionRiskScore: Number(args.risk ?? 10),
    impactScore: Number(args.impact ?? 50),
  };
  if (args.duration !== undefined) metrics.durationMs = Number(args.duration);
  if (args["tests-passed"] !== undefined) metrics.testsPassed = Number(args["tests-passed"]);
  if (args["tests-failed"] !== undefined) metrics.testsFailed = Number(args["tests-failed"]);
  if (args["files-touched"] !== undefined) metrics.filesTouched = Number(args["files-touched"]);

  const trend = {
    direction: String(args.trend ?? "stable"),
    deviationSignal: args.deviation === true || args.deviation === "true" || args.trend === "critical_drift",
  };
  if (typeof args["deviation-action"] === "string" && args["deviation-action"].trim().length >= 5) {
    trend.recommendedDeviationAction = args["deviation-action"].trim();
  }

  const eventBase = {
    eventId: `EVT-${dayStamp}-${suffix}`,
    schemaVersion: 1,
    timestamp,
    expiresAt,
    retentionClass: "investment_5y",
    folderId: folder.folderId,
    folderPath: folder.path,
    agentId: String(args.agent ?? "coordinator"),
    agentRole: String(args.role ?? folder.ownerRole),
    releaseVersion: String(args.version ?? "0.2.4"),
    eventType: String(args.type ?? "agent_handoff"),
    severity: String(args.severity ?? "info"),
    criticalFunction: String(args.fn ?? folder.criticalFunctions[0]),
    summary: String(args.summary ?? "").trim(),
    metrics,
    trend,
    tags: typeof args.tags === "string" ? args.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
    prevHash,
  };
  if (typeof args.commit === "string" && /^[a-f0-9]{7,40}$/.test(args.commit)) {
    eventBase.commitSha = args.commit;
  }

  const fullEvent = { ...eventBase, entryHash: computeTelemetryHash(eventBase) };
  fs.appendFileSync(targetFile, `${JSON.stringify(fullEvent)}\n`, "utf8");
  console.log(`LOGGED ${fullEvent.eventId} -> ${fullEvent.folderId} (${fileName}) hash=${fullEvent.entryHash.slice(0, 12)}...`);
}

function runSummary(args) {
  const registry = loadRegistry();
  const allEvents = [];
  if (fs.existsSync(streamsDir)) {
    const files = fs.readdirSync(streamsDir).filter((f) => f.endsWith(".jsonl")).sort();
    for (const f of files) {
      allEvents.push(...readStreamEvents(path.join(streamsDir, f)));
    }
  }

  const byFolder = registry.folders.map((folder) => {
    const events = allEvents.filter((e) => e.folderId === folder.folderId);
    const deviations = events.filter((e) => e.trend?.deviationSignal);
    const criticals = events.filter((e) => e.severity === "critical" || e.eventType === "critical_observation");
    const last = events[events.length - 1] ?? null;
    const avgRisk =
      events.length > 0
        ? Math.round((events.reduce((acc, e) => acc + (e.metrics?.regressionRiskScore ?? 0), 0) / events.length) * 10) /
          10
        : 0;
    return {
      folderId: folder.folderId,
      code: folder.code,
      path: folder.path,
      events: events.length,
      criticalObservations: criticals.length,
      activeDeviations: deviations.length,
      avgRisk,
      lastEventAt: last?.timestamp ?? null,
      lastSummary: last?.summary ?? null,
    };
  });

  if (args.json) {
    console.log(JSON.stringify({ totalEvents: allEvents.length, retentionDays: RETENTION_DAYS, folders: byFolder }, null, 2));
    return;
  }

  console.log(`GitArcade Telemetry Summary (${allEvents.length} events | retention: ${RETENTION_DAYS}d / 5y investment-grade)`);
  for (const row of byFolder) {
    console.log(
      `${row.folderId} [${row.code.padEnd(12)}] events=${String(row.events).padStart(2)} dev=${row.activeDeviations} crit=${row.criticalObservations} avgRisk=${row.avgRisk} | ${row.path}`,
    );
  }
}

const [cmd, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
if (cmd === "log") {
  runLog(args);
} else if (cmd === "summary") {
  runSummary(args);
} else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.error("Usage: node scripts/telemetry/cli.mjs <log|summary> [options]");
  process.exit(1);
}
