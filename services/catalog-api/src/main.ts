import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { CatalogFeed } from "@gitarcade/contracts";
import { SqliteGameRepository } from "./db.js";
import { createCatalogServer } from "./server.js";
import { TelemetryRepository } from "./telemetryRepo.js";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";
const dbPath = process.env.DATABASE_PATH ?? path.resolve(process.cwd(), "data/gitarcade.sqlite");
const ingestSecret = process.env.INGEST_SECRET || undefined;

const repo = new SqliteGameRepository(dbPath);
const telemetry = new TelemetryRepository(repo.db);

// Auto-seed from local dist-catalog/catalog.json and telemetry/ when present
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
const localFeedPath = path.resolve(repoRoot, "dist-catalog/catalog.json");
if (fs.existsSync(localFeedPath)) {
  const feed = JSON.parse(fs.readFileSync(localFeedPath, "utf8")) as CatalogFeed;
  repo.replaceCatalog(feed);
  console.log(`Seeded ${feed.games.length} games from ${localFeedPath}`);
}
const seededTelemetry = telemetry.seedFromDisk(repoRoot);
if (seededTelemetry.folders > 0) {
  console.log(`Seeded ${seededTelemetry.folders} indexed folders and ${seededTelemetry.events} telemetry events`);
}

const server = createCatalogServer({ repo, telemetry, ingestSecret });
server.listen(port, host, () => {
  console.log(`GitArcade Catalog API listening on http://${host}:${port}`);
});

process.on("SIGINT", () => {
  server.close(() => {
    repo.close();
    process.exit(0);
  });
});
