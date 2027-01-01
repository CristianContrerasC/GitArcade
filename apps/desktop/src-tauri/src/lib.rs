mod downloader;
mod launcher;
mod registry;
mod security;
mod updater;
mod webview_player;

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tokio_util::sync::CancellationToken;

use downloader::{build_safe_http_client, download_and_install_game, InstallRequest};
use launcher::validate_and_spawn;
use registry::{InstalledGame, LocalRegistry};
use security::{ensure_contained, validate_remote_url, verify_sha256};
use updater::{check_for_update, download_and_launch_installer, AppUpdateInfo};
use webview_player::open_web_game;

const KEYRING_SERVICE: &str = "dev.gitarcade.launcher";
const KEYRING_USER: &str = "github-pat";

struct AppState {
    registry: LocalRegistry,
    data_dir: PathBuf,
    default_install_root: PathBuf,
    active_cancels: Mutex<HashMap<String, CancellationToken>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ClientSettings {
    install_dir: String,
    has_github_token: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IntegrityResult {
    ok: bool,
    sha256: String,
    message: String,
}

#[cfg(windows)]
fn has_stored_token() -> bool {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .and_then(|e| e.get_password())
        .is_ok()
}

#[cfg(not(windows))]
fn has_stored_token() -> bool {
    false
}

#[tauri::command]
fn list_installed(state: State<'_, AppState>) -> Result<Vec<InstalledGame>, String> {
    let data = state.registry.load().map_err(|e| format!("IO_ABORT: {e}"))?;
    Ok(data.games.into_values().collect())
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<ClientSettings, String> {
    let dir = state
        .registry
        .effective_install_dir(&state.default_install_root)
        .map_err(|e| format!("IO_ABORT: {e}"))?;
    Ok(ClientSettings {
        install_dir: dir.to_string_lossy().to_string(),
        has_github_token: has_stored_token(),
    })
}

#[tauri::command]
fn set_install_dir(state: State<'_, AppState>, dir: String) -> Result<ClientSettings, String> {
    let path = PathBuf::from(dir.trim());
    if dir.trim().is_empty() || !path.is_absolute() {
        return Err("IO_ABORT: install directory must be an absolute path".to_string());
    }
    fs::create_dir_all(&path).map_err(|e| format!("IO_ABORT: {e}"))?;
    let mut data = state.registry.load().map_err(|e| format!("IO_ABORT: {e}"))?;
    data.install_dir = Some(path.to_string_lossy().to_string());
    state.registry.save(&data).map_err(|e| format!("IO_ABORT: {e}"))?;
    Ok(ClientSettings {
        install_dir: path.to_string_lossy().to_string(),
        has_github_token: has_stored_token(),
    })
}

#[tauri::command]
fn save_github_token(token: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
            .map_err(|e| format!("PERMISSION_DENIED: {e}"))?;
        entry
            .set_password(token.trim())
            .map_err(|e| format!("PERMISSION_DENIED: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = token;
        Err("OS Keychain token storage is enabled on Windows builds.".to_string())
    }
}

#[tauri::command]
fn delete_github_token() -> Result<(), String> {
    #[cfg(windows)]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
            .map_err(|e| format!("PERMISSION_DENIED: {e}"))?;
        let _ = entry.delete_credential();
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Ok(())
    }
}

#[tauri::command]
async fn fetch_remote_feed(url: String) -> Result<String, String> {
    let parsed = validate_remote_url(&url).map_err(|e| e.to_string())?;
    let client = build_safe_http_client(20)?;
    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| format!("NETWORK_ABORT: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("NETWORK_ABORT: HTTP {}", resp.status()));
    }
    resp.text().await.map_err(|e| format!("NETWORK_ABORT: {e}"))
}

#[tauri::command]
async fn download_and_install(
    app: AppHandle,
    state: State<'_, AppState>,
    request: InstallRequest,
) -> Result<InstalledGame, String> {
    let install_root = state
        .registry
        .effective_install_dir(&state.default_install_root)
        .map_err(|e| format!("IO_ABORT: {e}"))?;
    let token = CancellationToken::new();
    {
        let mut map = state.active_cancels.lock().map_err(|_| "IO_ABORT: lock poisoned")?;
        map.insert(request.slug.clone(), token.clone());
    }

    let result = download_and_install_game(&app, &install_root, request.clone(), token).await;
    {
        if let Ok(mut map) = state.active_cancels.lock() {
            map.remove(&request.slug);
        }
    }

    let installed = result?;
    state.registry.upsert(installed.clone()).map_err(|e| format!("IO_ABORT: {e}"))?;
    Ok(installed)
}

#[tauri::command]
fn cancel_download(state: State<'_, AppState>, slug: String) -> Result<(), String> {
    let map = state.active_cancels.lock().map_err(|_| "IO_ABORT: lock poisoned")?;
    if let Some(tok) = map.get(&slug) {
        tok.cancel();
    }
    Ok(())
}

#[tauri::command]
fn verify_integrity(state: State<'_, AppState>, slug: String) -> Result<IntegrityResult, String> {
    let data = state.registry.load().map_err(|e| format!("IO_ABORT: {e}"))?;
    let game = data
        .games
        .get(&slug)
        .ok_or_else(|| "NOT_FOUND: game not installed".to_string())?;
    let install_root = state
        .registry
        .effective_install_dir(&state.default_install_root)
        .map_err(|e| format!("IO_ABORT: {e}"))?;
    let exe_path = ensure_contained(&install_root.join("games"), Path::new(&game.entrypoint))
        .map_err(|e| e.to_string())?;

    match verify_sha256(&exe_path, &game.sha256) {
        Ok(sha) => Ok(IntegrityResult {
            ok: true,
            sha256: sha,
            message: "Integridad SHA-256 confirmada.".to_string(),
        }),
        Err(e) => Ok(IntegrityResult {
            ok: false,
            sha256: String::new(),
            message: e.to_string(),
        }),
    }
}

#[tauri::command]
fn launch_game(
    state: State<'_, AppState>,
    slug: String,
    confirmed_by_user: bool,
) -> Result<(), String> {
    let mut data = state.registry.load().map_err(|e| format!("IO_ABORT: {e}"))?;
    let game = data
        .games
        .get_mut(&slug)
        .ok_or_else(|| "NOT_FOUND: game not installed".to_string())?;
    let install_root = state
        .registry
        .effective_install_dir(&state.default_install_root)
        .map_err(|e| format!("IO_ABORT: {e}"))?;

    validate_and_spawn(&install_root, game, confirmed_by_user)?;
    if confirmed_by_user && !game.confirmed_by_user {
        game.confirmed_by_user = true;
        state.registry.save(&data).map_err(|e| format!("IO_ABORT: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn uninstall_game(state: State<'_, AppState>, slug: String) -> Result<(), String> {
    let install_root = state
        .registry
        .effective_install_dir(&state.default_install_root)
        .map_err(|e| format!("IO_ABORT: {e}"))?;
    if let Some(removed) = state.registry.remove(&slug).map_err(|e| format!("IO_ABORT: {e}"))? {
        let target = Path::new(&removed.install_path);
        if target.exists() {
            let safe = ensure_contained(&install_root.join("games"), target)
                .map_err(|e| e.to_string())?;
            fs::remove_dir_all(safe).map_err(|e| format!("IO_ABORT: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
async fn check_app_update() -> Result<AppUpdateInfo, String> {
    check_for_update().await
}

#[tauri::command]
async fn install_app_update(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    expected_sha256: String,
    version: String,
) -> Result<(), String> {
    download_and_launch_installer(&app, &state.data_dir, &download_url, &expected_sha256, &version).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app.path().app_local_data_dir()?;
            fs::create_dir_all(&data_dir)?;
            let state = AppState {
                registry: LocalRegistry::new(data_dir.join("registry.json")),
                data_dir: data_dir.clone(),
                default_install_root: data_dir.join("library"),
                active_cancels: Mutex::new(HashMap::new()),
            };
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_installed,
            get_settings,
            set_install_dir,
            save_github_token,
            delete_github_token,
            fetch_remote_feed,
            download_and_install,
            cancel_download,
            verify_integrity,
            launch_game,
            uninstall_game,
            check_app_update,
            install_app_update,
            open_web_game,
        ])
        .run(tauri::generate_context!())
        .expect("error while running GitArcade");
}
