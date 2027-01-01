import fs from "node:fs";
import path from "node:path";
import type { BlacklistEntry, CatalogBlacklist, GameEntry } from "@gitarcade/contracts";
import { selectWindowsAssets, type GitHubReleaseAssetRaw } from "./assets.js";
import type { GitHubApiClient } from "./github-client.js";

interface GitHubRepoProbeRaw {
  archived: boolean;
  disabled: boolean;
  pushed_at: string;
  license: { spdx_id?: string | null } | null;
}

interface GitHubReleaseProbeRaw {
  draft: boolean;
  prerelease: boolean;
  assets: GitHubReleaseAssetRaw[];
}

export interface BlacklistRepoProbe {
  archived: boolean;
  disabled: boolean;
  licenseSpdx: string | null;
  windowsAssetsCount: number;
  daysSincePush: number;
}

export interface BlacklistSignalEvaluation {
  candidatePositiveChange: boolean;
  summary: string;
  requiresAdminApproval: true;
  autoUnblock: false;
}

export interface BlacklistReviewResult {
  checkedCount: number;
  skippedNotDueCount: number;
  positiveCandidates: Array<{ slug: string; repo?: string; summary: string }>;
  markdownReport: string;
}

export function loadBlacklist(repoRoot: string): CatalogBlacklist {
  const blacklistPath = path.join(repoRoot, "catalog", "blacklist.json");
  if (!fs.existsSync(blacklistPath)) {
    throw new Error(`Required blacklist file missing: ${blacklistPath}`);
  }
  return JSON.parse(fs.readFileSync(blacklistPath, "utf8")) as CatalogBlacklist;
}

export function isEntryBlacklisted(
  entry: Pick<GameEntry, "slug" | "repo">,
  blacklist: CatalogBlacklist,
): BlacklistEntry | undefined {
  const entryRepoLower = entry.repo?.toLowerCase();
  return blacklist.entries.find((item) => {
    if (item.slug === entry.slug) return true;
    if (entryRepoLower && item.repo && item.repo.toLowerCase() === entryRepoLower) return true;
    return false;
  });
}

function hasExplicitSpdx(licenseSpdx: string | null): boolean {
  if (!licenseSpdx) return false;
  const trimmed = licenseSpdx.trim();
  return trimmed.length > 0 && trimmed.toUpperCase() !== "NOASSERTION" && trimmed.toUpperCase() !== "NONE";
}

export function evaluateBlacklistRepoSignal(
  item: BlacklistEntry,
  probe: BlacklistRepoProbe,
): BlacklistSignalEvaluation {
  const explicitLicense = hasExplicitSpdx(probe.licenseSpdx);
  const licenseLabel = probe.licenseSpdx ?? "sin licencia";

  if (item.category === "archived_repo") {
    const improved = !probe.archived && !probe.disabled && probe.windowsAssetsCount > 0 && explicitLicense;
    return {
      candidatePositiveChange: improved,
      summary: improved
        ? `Posible cambio positivo: repositorio desarchivado y activo (licencia ${licenseLabel}, ${probe.windowsAssetsCount} asset(s) Windows). Requiere visto bueno del Gran Administrador.`
        : `Sin cambio suficiente: archived=${probe.archived}, disabled=${probe.disabled}, license=${licenseLabel}, winAssets=${probe.windowsAssetsCount}.`,
      requiresAdminApproval: true,
      autoUnblock: false,
    };
  }

  if (item.category === "missing_windows_release" || item.category === "unverified_license") {
    const improved = !probe.archived && !probe.disabled && probe.windowsAssetsCount > 0 && explicitLicense;
    return {
      candidatePositiveChange: improved,
      summary: improved
        ? `Posible cambio positivo: licencia explícita (${licenseLabel}) y ${probe.windowsAssetsCount} asset(s) Windows verificados. Requiere visto bueno del Gran Administrador.`
        : `Sin cambio suficiente: archived=${probe.archived}, license=${licenseLabel}, winAssets=${probe.windowsAssetsCount}.`,
      requiresAdminApproval: true,
      autoUnblock: false,
    };
  }

  // Legal/policy categories require explicit human documentary verification by the Gran Administrador.
  return {
    candidatePositiveChange: false,
    summary: `Revisión legal manual requerida (${item.category}). Estado API informativo: archived=${probe.archived}, license=${licenseLabel}, winAssets=${probe.windowsAssetsCount}, lastPush=${Math.round(probe.daysSincePush)}d.`,
    requiresAdminApproval: true,
    autoUnblock: false,
  };
}

export async function runBlacklistReview(
  client: GitHubApiClient,
  blacklist: CatalogBlacklist,
  opts: { now?: Date; force?: boolean } = {},
): Promise<BlacklistReviewResult> {
  const now = opts.now ?? new Date();
  const force = Boolean(opts.force);

  let checkedCount = 0;
  let skippedNotDueCount = 0;
  const positiveCandidates: Array<{ slug: string; repo?: string; summary: string }> = [];
  const rows: string[] = [];

  for (const item of blacklist.entries) {
    const nextReviewMs = Date.parse(item.nextReviewAt);
    const isDue = !Number.isFinite(nextReviewMs) || now.getTime() >= nextReviewMs;

    if (!force && !isDue) {
      skippedNotDueCount += 1;
      rows.push(`| \`${item.slug}\` | ${item.repo ? `\`${item.repo}\`` : "—"} | \`${item.category}\` | No vencida (${item.nextReviewAt.slice(0, 10)}) |`);
      continue;
    }

    checkedCount += 1;
    if (!item.repo) {
      rows.push(`| \`${item.slug}\` | — | \`${item.category}\` | Sin repositorio GitHub; requiere revisión manual del Gran Administrador |`);
      continue;
    }

    try {
      const repo = await client.getJson<GitHubRepoProbeRaw>(`https://api.github.com/repos/${item.repo}`);
      const releases = await client.getJson<GitHubReleaseProbeRaw[]>(
        `https://api.github.com/repos/${item.repo}/releases?per_page=3`,
      );
      let windowsAssetsCount = 0;
      for (const rel of releases) {
        if (rel.draft) continue;
        windowsAssetsCount += selectWindowsAssets(rel.assets ?? []).length;
      }
      const daysSincePush = Math.max(
        0,
        (now.getTime() - new Date(repo.pushed_at).getTime()) / (1000 * 60 * 60 * 24),
      );
      const signal = evaluateBlacklistRepoSignal(item, {
        archived: repo.archived,
        disabled: repo.disabled,
        licenseSpdx: repo.license?.spdx_id ?? null,
        windowsAssetsCount,
        daysSincePush,
      });

      if (signal.candidatePositiveChange) {
        positiveCandidates.push({
          slug: item.slug,
          repo: item.repo,
          summary: signal.summary,
        });
      }
      const flag = signal.candidatePositiveChange ? "POSIBLE CAMBIO POSITIVO (pendiente admin)" : "Sin cambio / bloqueo vigente";
      rows.push(`| \`${item.slug}\` | \`${item.repo}\` | \`${item.category}\` | **${flag}** — ${signal.summary} |`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      rows.push(`| \`${item.slug}\` | \`${item.repo}\` | \`${item.category}\` | Error API: ${msg} |`);
    }
  }

  const lines: string[] = [
    "# Revisión de Lista Negra — GitArcade (cada 30 días)",
    "",
    `> **POLÍTICA OBLIGATORIA:** \`autoUnblockAllowed: false\`. Solo el **Gran Administrador (${blacklist.policy.adminHandle})** puede aprobar un cambio positivo, retirar una entrada de \`catalog/blacklist.json\` o moverla a \`catalog/games/\`. Ningún agente ni automatización tiene permiso de desbloqueo.`,
    "",
    `- **Fecha de ejecución:** \`${now.toISOString()}\``,
    `- **Modo:** ${force ? "Forzado (todas las entradas)" : "Estándar (solo entradas vencidas >= 30 días)"}`,
    `- **Revisadas:** ${checkedCount} | **Omitidas (aún no vencen):** ${skippedNotDueCount} | **Candidatas a revisión del Gran Administrador:** ${positiveCandidates.length}`,
    "",
    "| Slug | Repositorio | Categoría | Dictamen (solo lectura) |",
    "| :--- | :--- | :--- | :--- |",
    ...rows,
    "",
  ];

  return {
    checkedCount,
    skippedNotDueCount,
    positiveCandidates,
    markdownReport: lines.join("\n"),
  };
}
