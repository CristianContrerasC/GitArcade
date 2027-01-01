import type { CatalogFeed, CatalogGame } from "@gitarcade/contracts";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { openWebGamePopup, sanitizeWebGameLabel, validateWebGameUrl } from "./webGameWindow";

export interface InstalledGame {
  id: string;
  slug: string;
  title: string;
  version: string;
  installPath: string;
  entrypoint: string;
  sha256: string;
  confirmedByUser: boolean;
  installedAt: string;
  sourceMode: string;
}

export interface DownloadProgress {
  slug: string;
  stage: "downloading" | "verifying" | "extracting" | "done" | "aborted" | "error";
  downloadedBytes: number;
  totalBytes: number;
  message?: string;
}

export interface ClientSettings {
  installDir: string;
  hasGithubToken: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function openExternal(url: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Enlace no válido.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Solo se permiten enlaces seguros (HTTPS).");
  }
  if (isTauriRuntime()) {
    await openUrl(parsed.toString());
    return;
  }
  window.open(parsed.toString(), "_blank", "noopener,noreferrer");
}

export async function openWebGame(slug: string, title: string, url: string): Promise<void> {
  sanitizeWebGameLabel(slug);
  const safeUrl = validateWebGameUrl(url);
  if (isTauriRuntime()) {
    await invoke("open_web_game", { slug, title, url: safeUrl });
    return;
  }
  openWebGamePopup(slug, safeUrl);
}

export async function listInstalled(): Promise<InstalledGame[]> {
  if (!isTauriRuntime()) return [];
  return invoke<InstalledGame[]>("list_installed");
}

export async function getClientSettings(): Promise<ClientSettings> {
  if (!isTauriRuntime()) {
    return { installDir: "(Vista previa web — instala el .exe de Windows)", hasGithubToken: false };
  }
  return invoke<ClientSettings>("get_settings");
}

export async function setInstallDir(dir: string): Promise<ClientSettings> {
  if (!isTauriRuntime()) {
    throw new Error("Solo disponible en la aplicación de escritorio Windows.");
  }
  return invoke<ClientSettings>("set_install_dir", { dir });
}

export async function saveGithubToken(token: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("El almacenamiento seguro Keychain solo está disponible en escritorio.");
  }
  await invoke("save_github_token", { token });
}

export async function deleteGithubToken(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("delete_github_token");
}

export async function fetchRemoteFeed(url: string): Promise<CatalogFeed> {
  if (isTauriRuntime()) {
    const raw = await invoke<string>("fetch_remote_feed", { url });
    return JSON.parse(raw) as CatalogFeed;
  }
  if (!url.startsWith("https://") && !url.startsWith("http://127.0.0.1") && !url.startsWith("http://localhost")) {
    throw new Error("Solo se permiten feeds HTTPS.");
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo cargar el feed (${res.status})`);
  return (await res.json()) as CatalogFeed;
}

export async function downloadAndInstall(game: CatalogGame, version?: string): Promise<InstalledGame> {
  if (!isTauriRuntime()) {
    throw new Error("La descarga e instalación requieren el ejecutable Windows de GitArcade.");
  }
  const release =
    (version ? game.releases.find((r) => r.version === version) : undefined) ??
    game.releases.find((r) => !r.prerelease) ??
    game.releases[0];
  const asset = release?.assets.find((a) => a.os === "windows");
  if (!release || !asset) {
    throw new Error("Este juego no tiene un ejecutable Windows válido en su release.");
  }
  return invoke<InstalledGame>("download_and_install", {
    request: {
      id: game.id,
      slug: game.slug,
      title: game.title,
      version: release.version,
      url: asset.url,
      expectedSha256: asset.sha256 ?? null,
      format: asset.format,
      fileName: asset.name,
      preferredEntrypoint: asset.entrypoint ?? null,
      sourceMode: game.sourceMode,
    },
  });
}

export async function cancelDownload(slug: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("cancel_download", { slug });
}

export async function verifyIntegrity(slug: string): Promise<{ ok: boolean; sha256: string; message: string }> {
  if (!isTauriRuntime()) {
    throw new Error("La verificación local solo está disponible en la app de escritorio.");
  }
  return invoke("verify_integrity", { slug });
}

export async function launchGame(slug: string, confirmedByUser: boolean): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("El lanzamiento de ejecutables requiere la app de escritorio.");
  }
  await invoke("launch_game", { slug, confirmedByUser });
}

export async function uninstallGame(slug: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("uninstall_game", { slug });
}

export interface AppUpdateInfo {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes: string;
  downloadUrl: string | null;
  expectedSha256: string | null;
  sizeBytes: number;
  releaseUrl: string;
}

export interface AppUpdateProgress {
  stage: "downloading" | "launching";
  downloadedBytes: number;
  totalBytes: number;
  message?: string;
}

export async function checkAppUpdate(): Promise<AppUpdateInfo | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AppUpdateInfo>("check_app_update");
}

export async function installAppUpdate(info: AppUpdateInfo): Promise<void> {
  if (!isTauriRuntime() || !info.downloadUrl || !info.expectedSha256) {
    throw new Error("No hay una actualización descargable disponible.");
  }
  await invoke("install_app_update", {
    downloadUrl: info.downloadUrl,
    expectedSha256: info.expectedSha256,
    version: info.latestVersion,
  });
}

export async function onAppUpdateProgress(
  handler: (progress: AppUpdateProgress) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<AppUpdateProgress>("app-update-progress", (event) => handler(event.payload));
}

export async function onDownloadProgress(
  handler: (progress: DownloadProgress) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<DownloadProgress>("download-progress", (event) => handler(event.payload));
}
