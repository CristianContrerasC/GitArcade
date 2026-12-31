use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::StreamExt;
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;

use crate::registry::InstalledGame;
use crate::security::{safe_extract_zip, validate_relative_path, validate_remote_url, SecurityError};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallRequest {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub version: String,
    pub url: String,
    pub expected_sha256: Option<String>,
    pub format: String,
    pub file_name: String,
    pub preferred_entrypoint: Option<String>,
    pub source_mode: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub slug: String,
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub message: Option<String>,
}

fn emit_progress(app: &AppHandle, payload: DownloadProgress) {
    let _ = app.emit("download-progress", payload);
}

pub fn build_safe_http_client(timeout_secs: u64) -> Result<reqwest::Client, String> {
    let policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many redirects");
        }
        if let Err(err) = validate_remote_url(attempt.url().as_str()) {
            return attempt.error(err);
        }
        attempt.follow()
    });

    reqwest::Client::builder()
        .redirect(policy)
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent("GitArcade/0.1.0")
        .build()
        .map_err(|e| format!("NETWORK_ABORT: {e}"))
}

fn find_entrypoint(
    install_dir: &Path,
    preferred: Option<&str>,
    extracted: &[PathBuf],
) -> Result<PathBuf, String> {
    if let Some(pref) = preferred {
        let rel = validate_relative_path(pref).map_err(|e| e.to_string())?;
        let candidate = install_dir.join(rel);
        if candidate.exists() {
            return Ok(candidate);
        }
    }
    let mut exes: Vec<&PathBuf> = extracted
        .iter()
        .filter(|p| {
            p.extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("exe"))
                .unwrap_or(false)
        })
        .collect();
    exes.sort_by_key(|p| {
        let name = p
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let penalty = if name.contains("unins") || name.contains("crash") || name.contains("updater") {
            100usize
        } else {
            0usize
        };
        penalty + p.components().count()
    });
    exes.first()
        .map(|p| (*p).clone())
        .ok_or_else(|| "IO_ABORT: no Windows .exe entrypoint found after extraction".to_string())
}

pub async fn download_and_install_game(
    app: &AppHandle,
    install_root: &Path,
    req: InstallRequest,
    cancel: CancellationToken,
) -> Result<InstalledGame, String> {
    let url = validate_remote_url(&req.url).map_err(|e| e.to_string())?;
    let safe_slug = validate_relative_path(&req.slug).map_err(|e| e.to_string())?;
    let safe_file = validate_relative_path(&req.file_name).map_err(|e| e.to_string())?;

    let games_dir = install_root.join("games");
    let staging_dir = install_root.join(".staging").join(&safe_slug);
    let final_dir = games_dir.join(&safe_slug);
    let backup_dir = install_root.join(".staging").join(format!("{}.bak", req.slug));
    let part_path = staging_dir.join(format!("{}.part", safe_file.to_string_lossy().replace('/', "_")));

    let _ = fs::remove_dir_all(&staging_dir);
    fs::create_dir_all(&staging_dir).map_err(|e| format!("IO_ABORT: {e}"))?;

    let client = build_safe_http_client(300)?;
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| {
            let _ = fs::remove_dir_all(&staging_dir);
            format!("NETWORK_ABORT: {e}")
        })?;

    if !response.status().is_success() {
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(format!("NETWORK_ABORT: HTTP {}", response.status()));
    }

    let total_bytes = response.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut file = File::create(&part_path).map_err(|e| {
        let _ = fs::remove_dir_all(&staging_dir);
        format!("IO_ABORT: {e}")
    })?;

    let mut stream = response.bytes_stream();
    while let Some(chunk_res) = tokio::select! {
        _ = cancel.cancelled() => {
            drop(file);
            let _ = fs::remove_dir_all(&staging_dir);
            emit_progress(app, DownloadProgress {
                slug: req.slug.clone(),
                stage: "aborted".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                message: Some("Descarga cancelada por el usuario.".to_string()),
            });
            return Err("CANCELLED: download aborted cleanly".to_string());
        }
        next = stream.next() => next
    } {
        let chunk = chunk_res.map_err(|e| {
            let _ = fs::remove_dir_all(&staging_dir);
            format!("NETWORK_ABORT: {e}")
        })?;
        file.write_all(&chunk).map_err(|e| {
            let _ = fs::remove_dir_all(&staging_dir);
            format!("IO_ABORT: {e}")
        })?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;
        emit_progress(app, DownloadProgress {
            slug: req.slug.clone(),
            stage: "downloading".to_string(),
            downloaded_bytes: downloaded,
            total_bytes,
            message: None,
        });
    }
    drop(file);

    emit_progress(app, DownloadProgress {
        slug: req.slug.clone(),
        stage: "verifying".to_string(),
        downloaded_bytes: downloaded,
        total_bytes,
        message: Some("Verificando huella SHA-256...".to_string()),
    });

    let actual_sha = hex::encode(hasher.finalize());
    if let Some(expected) = &req.expected_sha256 {
        let exp = expected.trim().to_ascii_lowercase();
        if actual_sha != exp {
            let _ = fs::remove_dir_all(&staging_dir);
            return Err(SecurityError::HashMismatch {
                expected: exp,
                actual: actual_sha,
            }
            .to_string());
        }
    }

    emit_progress(app, DownloadProgress {
        slug: req.slug.clone(),
        stage: "extracting".to_string(),
        downloaded_bytes: downloaded,
        total_bytes,
        message: Some("Preparando archivos de forma segura...".to_string()),
    });

    let payload_dir = staging_dir.join("payload");
    let extracted = if req.format.eq_ignore_ascii_case("zip") {
        safe_extract_zip(&part_path, &payload_dir).map_err(|e| {
            let _ = fs::remove_dir_all(&staging_dir);
            e.to_string()
        })?
    } else {
        fs::create_dir_all(&payload_dir).map_err(|e| format!("IO_ABORT: {e}"))?;
        let dest_exe = payload_dir.join(&safe_file);
        fs::rename(&part_path, &dest_exe).map_err(|e| format!("IO_ABORT: {e}"))?;
        vec![dest_exe]
    };
    let _ = fs::remove_file(&part_path);

    let staged_entry = find_entrypoint(&payload_dir, req.preferred_entrypoint.as_deref(), &extracted)?;
    let rel_entry = staged_entry
        .strip_prefix(&payload_dir)
        .map_err(|_| "IO_ABORT: invalid entrypoint prefix".to_string())?
        .to_path_buf();

    // Atomic swap with rollback
    fs::create_dir_all(&games_dir).map_err(|e| format!("IO_ABORT: {e}"))?;
    let _ = fs::remove_dir_all(&backup_dir);
    let had_existing = final_dir.exists();
    if had_existing {
        fs::rename(&final_dir, &backup_dir).map_err(|e| format!("IO_ABORT: {e}"))?;
    }
    if let Err(err) = fs::rename(&payload_dir, &final_dir) {
        if had_existing {
            let _ = fs::rename(&backup_dir, &final_dir);
        }
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(format!("IO_ABORT: swap failed ({err}), rolled back"));
    }
    let _ = fs::remove_dir_all(&backup_dir);
    let _ = fs::remove_dir_all(&staging_dir);

    let final_exe = final_dir.join(&rel_entry);
    let exe_sha256 = crate::security::sha256_file(&final_exe).map_err(|e| e.to_string())?;
    let now_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .to_string();

    emit_progress(app, DownloadProgress {
        slug: req.slug.clone(),
        stage: "done".to_string(),
        downloaded_bytes: downloaded,
        total_bytes: total_bytes.max(downloaded),
        message: Some("Instalado y verificado.".to_string()),
    });

    Ok(InstalledGame {
        id: req.id,
        slug: req.slug,
        title: req.title,
        version: req.version,
        install_path: final_dir.to_string_lossy().to_string(),
        entrypoint: final_exe.to_string_lossy().to_string(),
        sha256: exe_sha256,
        confirmed_by_user: false,
        installed_at: now_epoch,
        source_mode: req.source_mode,
    })
}
