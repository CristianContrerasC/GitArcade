import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { QualityPolicy } from "@gitarcade/contracts";
import { parseGitHubDigest, selectWindowsAssets } from "./assets.js";
import { evaluateQuality } from "./scorer.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const policy = JSON.parse(
  fs.readFileSync(path.resolve(here, "../../../packages/contracts/quality-policy.json"), "utf8"),
) as QualityPolicy;

test("selectWindowsAssets rejects Linux/macOS/debug assets even with x64/x86_64", () => {
  const assets = selectWindowsAssets([
    {
      name: "BrogueCE-v1.16-linux-x86_64.zip",
      browser_download_url: "https://github.com/a/b/releases/download/v1/linux.zip",
      size: 1000,
    },
    {
      name: "Game-macos-x64.zip",
      browser_download_url: "https://github.com/a/b/releases/download/v1/mac.zip",
      size: 1000,
    },
    {
      name: "Game-v1-windows-x86_64.dbg",
      browser_download_url: "https://github.com/a/b/releases/download/v1/game.dbg",
      size: 1000,
    },
    {
      name: "Game-v1-windows-x86_64.zip",
      browser_download_url: "https://github.com/a/b/releases/download/v1/win.zip",
      size: 2500,
      digest: "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    },
  ]);

  assert.equal(assets.length, 1);
  assert.equal(assets[0].os, "windows");
  assert.equal(assets[0].architecture, "x64");
  assert.equal(assets[0].format, "zip");
  assert.equal(
    assets[0].sha256,
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  );
});

test("parseGitHubDigest validates sha256 prefix and length", () => {
  assert.equal(parseGitHubDigest("sha256:bad"), undefined);
  assert.equal(parseGitHubDigest("md5:0123456789abcdef"), undefined);
  assert.equal(
    parseGitHubDigest("sha256:" + "A".repeat(64)),
    "a".repeat(64),
  );
});

test("evaluateQuality classifies strong game as featured", () => {
  const result = evaluateQuality(
    {
      entry: {
        slug: "test-game",
        title: "Test Game",
        summary: "Great free indie roguelike game with strong public reception.",
        provider: "github",
        repo: "owner/repo",
        sourceMode: "itch_github",
        itchUrl: "https://owner.itch.io/test-game",
        license: "MIT",
        freeVerified: true,
        tags: ["roguelike"],
      },
      stars: 7000,
      forks: 900,
      totalDownloads: 250000,
      daysSinceLastRelease: 20,
      hasDescription: true,
      hasHomepage: true,
      hasCover: true,
      coverSource: "github_repo",
      windowsAssets: [
        {
          name: "Test-Win64.zip",
          url: "https://github.com/owner/repo/releases/download/v1/Test-Win64.zip",
          size: 5000000,
          sha256: "a".repeat(64),
          os: "windows",
          architecture: "x64",
          format: "zip",
        },
      ],
    },
    policy,
  );
  assert.equal(result.tier, "featured");
  assert.ok(result.score >= 75);
});

test("evaluateQuality quarantines games without Windows asset", () => {
  const result = evaluateQuality(
    {
      entry: {
        slug: "no-win",
        title: "No Win",
        summary: "Game with missing Windows executable release asset.",
        provider: "github",
        repo: "owner/no-win",
        sourceMode: "github_oss",
        license: "MIT",
        freeVerified: true,
        tags: ["arcade"],
      },
      stars: 5000,
      forks: 200,
      totalDownloads: 10000,
      daysSinceLastRelease: 10,
      hasDescription: true,
      hasHomepage: true,
      hasCover: true,
      coverSource: "github_repo",
      windowsAssets: [],
    },
    policy,
  );
  assert.equal(result.tier, "quarantine");
});
