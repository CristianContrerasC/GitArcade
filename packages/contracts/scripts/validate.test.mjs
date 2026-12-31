import test from "node:test";
import assert from "node:assert/strict";
import { validateGameEntry, validateQualityPolicy } from "./validate.mjs";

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
