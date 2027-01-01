import test from "node:test";
import assert from "node:assert/strict";
import {
  findBlacklistViolations,
  validateBlacklist,
  validateGameEntry,
  validateQualityPolicy,
} from "./validate.mjs";

test("accepts valid itch_github game entry", () => {
  const errors = validateGameEntry({
    slug: "shattered-pixel-dungeon",
    title: "Shattered Pixel Dungeon",
    summary: "Traditional roguelike dungeon crawler with pixel art and deep replayability.",
    provider: "github",
    repo: "00-Evan/shattered-pixel-dungeon",
    sourceMode: "itch_github",
    itchUrl: "https://00-evan.itch.io/shattered-pixel-dungeon",
    license: "GPL-3.0",
    freeVerified: true,
    tags: ["roguelike", "pixel-art"],
  });
  assert.deepEqual(errors, []);
});

test("rejects itch_github entry without itchUrl", () => {
  const errors = validateGameEntry({
    slug: "missing-itch",
    title: "Missing Itch",
    summary: "A valid summary with more than ten characters.",
    provider: "github",
    repo: "owner/repo",
    sourceMode: "itch_github",
    license: "MIT",
    freeVerified: true,
    tags: ["action"],
  });
  assert.ok(errors.some((e) => e.includes("itchUrl")));
});

test("rejects unsafe entrypoint traversal", () => {
  const errors = validateGameEntry({
    slug: "evil-entry",
    title: "Evil Entry",
    summary: "A valid summary with more than ten characters.",
    provider: "github",
    repo: "owner/repo",
    sourceMode: "github_oss",
    license: "MIT",
    freeVerified: true,
    tags: ["action"],
    entrypoint: "../cmd.exe",
  });
  assert.ok(errors.some((e) => e.includes("entrypoint")));
});

test("rejects non-100 quality policy weight sum", () => {
  const errors = validateQualityPolicy({
    weights: { reception: 30, maintenance: 20, docsLicense: 15, coverAssets: 10, safety: 15 },
    thresholds: { featured: 75, verified: 50 },
  });
  assert.equal(errors.length, 1);
});

test("accepts valid web_playable game entry with provider web and no repo", () => {
  const errors = validateGameEntry({
    slug: "conchetufight",
    title: "ConchetuFight",
    summary: "Juego chileno de peleas arcade gratis directo en el navegador.",
    provider: "web",
    sourceMode: "web_playable",
    playUrl: "https://conchetufight.cl/jugar/",
    homepageUrl: "https://conchetufight.cl/",
    license: "Freeware (Web Oficial)",
    freeVerified: true,
    tags: ["peleas", "lucha", "arcade", "indie", "chile"],
  });
  assert.deepEqual(errors, []);
});

test("accepts valid web_playable game entry with provider web and optional reference repo", () => {
  const errors = validateGameEntry({
    slug: "conchetufight",
    title: "ConchetuFight",
    summary: "Juego chileno de peleas arcade gratis directo en el navegador.",
    provider: "web",
    repo: "lextrack/Conchetufight",
    sourceMode: "web_playable",
    playUrl: "https://conchetufight.cl/jugar/",
    license: "Freeware (Web Oficial)",
    freeVerified: true,
    tags: ["peleas", "arcade"],
  });
  assert.deepEqual(errors, []);
});

test("accepts valid web_playable game entry with provider github and repo", () => {
  const errors = validateGameEntry({
    slug: "conchetufight",
    title: "ConchetuFight",
    summary: "Juego chileno de peleas arcade gratis directo en el navegador.",
    provider: "github",
    repo: "lextrack/Conchetufight",
    sourceMode: "web_playable",
    playUrl: "https://conchetufight.cl/jugar/",
    license: "MIT",
    freeVerified: true,
    tags: ["peleas", "arcade"],
  });
  assert.deepEqual(errors, []);
});

test("rejects web_playable without valid https playUrl", () => {
  const missing = validateGameEntry({
    slug: "missing-play",
    title: "Missing Play",
    summary: "A valid summary with more than ten characters.",
    provider: "web",
    sourceMode: "web_playable",
    license: "Freeware",
    freeVerified: true,
    tags: ["peleas"],
  });
  assert.ok(missing.some((e) => e.includes("playUrl")));

  const insecure = validateGameEntry({
    slug: "http-play",
    title: "HTTP Play",
    summary: "A valid summary with more than ten characters.",
    provider: "web",
    sourceMode: "web_playable",
    playUrl: "http://example.com/play",
    license: "Freeware",
    freeVerified: true,
    tags: ["peleas"],
  });
  assert.ok(insecure.some((e) => e.includes("playUrl")));
});

test("rejects provider web for non-web_playable sourceMode and rejects github without repo", () => {
  const badProvider = validateGameEntry({
    slug: "bad-provider",
    title: "Bad Provider",
    summary: "A valid summary with more than ten characters.",
    provider: "web",
    sourceMode: "github_oss",
    license: "MIT",
    freeVerified: true,
    tags: ["accion"],
  });
  assert.ok(badProvider.some((e) => e.includes("provider")));

  const missingRepo = validateGameEntry({
    slug: "gh-no-repo",
    title: "GitHub No Repo",
    summary: "A valid summary with more than ten characters.",
    provider: "github",
    sourceMode: "web_playable",
    playUrl: "https://example.com/play",
    license: "MIT",
    freeVerified: true,
    tags: ["peleas"],
  });
  assert.ok(missingRepo.some((e) => e.includes("repo")));
});

test("validates blacklist policy and enforces 30-day manual admin lock", () => {
  const validBlacklist = {
    schemaVersion: 1,
    policy: {
      reviewIntervalDays: 30,
      autoUnblockAllowed: false,
      approvalAuthority: "gran-administrador",
      adminHandle: "@CristianContrerasC",
      summary: "Revisión obligatoria cada 30 días. Solo el Gran Administrador puede desbloquear entradas.",
    },
    entries: [
      {
        slug: "lucas-chess",
        title: "Lucas Chess R",
        repo: "lukasmonk/lucaschessR2",
        category: "archived_repo",
        reason: "Repositorio archivado en solo lectura desde junio de 2026.",
        positiveChangeCriteria: "Que el repositorio sea desarchivado o exista sucesor oficial activo con SHA-256.",
        addedBy: "gran-administrador",
        addedAt: "2027-01-01T17:16:12Z",
        lastCheckedAt: "2027-01-01T17:16:12Z",
        nextReviewAt: "2027-01-31T17:16:12Z",
        positiveChangeDetected: false,
      },
    ],
  };
  assert.deepEqual(validateBlacklist(validBlacklist), []);

  const badPolicy = structuredClone(validBlacklist);
  badPolicy.policy.autoUnblockAllowed = true;
  badPolicy.policy.reviewIntervalDays = 7;
  const badErrors = validateBlacklist(badPolicy);
  assert.ok(badErrors.some((e) => e.includes("autoUnblockAllowed")));
  assert.ok(badErrors.some((e) => e.includes("reviewIntervalDays")));
});

test("findBlacklistViolations blocks matching slug or repo (case-insensitive)", () => {
  const blacklist = {
    schemaVersion: 1,
    policy: {
      reviewIntervalDays: 30,
      autoUnblockAllowed: false,
      approvalAuthority: "gran-administrador",
      adminHandle: "@CristianContrerasC",
      summary: "Lista negra con revisión cada 30 días bajo autorización exclusiva del Gran Administrador.",
    },
    entries: [
      {
        slug: "lucas-chess",
        title: "Lucas Chess R",
        repo: "lukasmonk/lucaschessR2",
        category: "archived_repo",
        reason: "Repositorio archivado en solo lectura.",
        positiveChangeCriteria: "Desarchivado oficial y release Windows activo con SHA-256.",
        addedBy: "gran-administrador",
        addedAt: "2027-01-01T17:16:12Z",
        lastCheckedAt: "2027-01-01T17:16:12Z",
        nextReviewAt: "2027-01-31T17:16:12Z",
        positiveChangeDetected: false,
      },
    ],
  };

  const slugViolation = findBlacklistViolations(
    [{ slug: "lucas-chess", repo: "someone/fork" }],
    blacklist,
  );
  assert.equal(slugViolation.length, 1);
  assert.ok(slugViolation[0].includes("BLACKLIST_VIOLATION"));

  const repoViolation = findBlacklistViolations(
    [{ slug: "lucas-chess-alt", repo: "LukasMonk/LucasChessR2" }],
    blacklist,
  );
  assert.equal(repoViolation.length, 1);
  assert.ok(repoViolation[0].includes("BLACKLIST_VIOLATION"));

  const clean = findBlacklistViolations(
    [{ slug: "etterna", repo: "etternagame/etterna" }],
    blacklist,
  );
  assert.deepEqual(clean, []);
});
