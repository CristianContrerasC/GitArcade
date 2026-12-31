import type { GameEntry } from "@gitarcade/contracts";
import type { GitHubApiClient } from "../github-client.js";

export interface OsglCandidate {
  file: string;
  title: string;
  repo?: string;
}

/**
 * Optional CC0-1.0 seed importer reading Trilarion/opensourcegames `entries/` via GitHub API (zero clone).
 * Disabled by default unless ENABLE_OSGL_IMPORTER=true.
 */
export async function fetchOsglCandidates(
  client: GitHubApiClient,
  osglRepo = "Trilarion/opensourcegames",
  limit = 10,
): Promise<OsglCandidate[]> {
  const entries = await client.getJson<Array<{ name: string; type: string; download_url?: string }>>(
    `https://api.github.com/repos/${osglRepo}/contents/entries`,
  );
  const selected = entries.filter((e) => e.type === "file" && e.name.endsWith(".md")).slice(0, limit);
  return selected.map((e) => ({
    file: e.name,
    title: e.name.replace(/\.md$/i, "").replace(/_/g, " "),
  }));
}

export function isOsglEnabled(): boolean {
  return process.env.ENABLE_OSGL_IMPORTER === "true";
}

export function toDraftGameEntry(candidate: OsglCandidate, repo: string, license: string): GameEntry {
  const slug = candidate.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return {
    slug,
    title: candidate.title,
    summary: `Candidato importado desde OSGL (CC0-1.0): ${candidate.title}.`,
    provider: "github",
    repo,
    sourceMode: "github_oss",
    license,
    freeVerified: true,
    tags: ["open-source"],
    status: "active",
  };
}
