use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::process::Command;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use crate::downloader::build_safe_http_client;
use crate::security::{validate_remote_url, SecurityError};

const RELEASES_LATEST_API: &str =
    "https://api.github.com/repos/CristianContrerasC/GitArcade/releases/latest";
const TRUSTED_UPDATE_HOSTS: &[&str] = &[
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub update_available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub release_notes: String,
    pub download_url: Option<String>,
    pub expected_sha256: Option<String>,
    pub size_bytes: u64,
    pub release_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateProgress {
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    digest: Option<String>,
}

pub fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let core = trimmed.split('-').next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(c), Some(l)) => l > c,
        _ => false,
    }
}

pub fn validate_trusted_update_url(raw: &str) -> Result<url::Url, String> {
    let parsed = validate_remote_url(raw).map_err(|e| e.to_string())?;
    let host = parsed
        .host_str()
        .ok_or_else(|| "SSRF_BLOCKED: missing host".to_string())?
        .to_ascii_lowercase();
    if !TRUSTED_UPDATE_HOSTS.iter().any(|h| *h == host) {
        return Err(format!("SSRF_BLOCKED: untrusted update host ({host})"));
    }
    Ok(parsed)
}

pub fn parse_sha256_sums(contents: &str, target_file: &str) -> Option<String> {
    for line in contents.lines() {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?;
        if name.eq_ignore_ascii_case(target_file)
            && hash.len() == 64
            && hash.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn parse_digest(digest: Option<&str>) -> Option<String> {
    let raw = digest?.trim();
    let hex_part = raw.strip_prefix("sha256:")?;
    if hex_part.len() == 64 && hex_part.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(hex_part.to_ascii_lowercase())
    } else {
        None
    }
}

pub async fn check_for_update() -> Result<AppUpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = build_safe_http_client(15)?;
    let resp = client
        .get(RELEASES_LATEST_API)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("NETWORK_ABORT: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("NETWORK_ABORT: HTTP {}", resp.status()));
    }

    let release: GitHubRelease = resp
        .json()
        .await
        .map_err(|e| format!("NETWORK_ABORT: invalid release JSON ({e})"))?;

    let latest = release.tag_name.trim_start_matches('v').to_string();
    let available = is_newer_version(&current, &latest);

    let setup_asset = release
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("GitArcade-setup.exe"));

    let mut expected_sha256 = setup_asset.and_then(|a| parse_digest(a.digest.as_deref()));

    // Fallback to SHA256SUMS.txt from the same release if digest header was absent
    if expected_sha256.is_none() {
        if let Some(sums_asset) = release
            .assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case("SHA256SUMS.txt"))
        {
            if let Ok(sums_url) = validate_trusted_update_url(&sums_asset.browser_download_url) {
                if let Ok(sums_resp) = client.get(sums_url).send().await {
                    if let Ok(text) = sums_resp.text().await {
                        expected_sha256 = parse_sha256_sums(&text, "GitArcade-setup.exe");
                    }
                }
            }
        }
    }

    Ok(AppUpdateInfo {
        update_available: available && setup_asset.is_some() && expected_sha256.is_some(),
        current_version: current,
        latest_version: latest,
        release_notes: release.body.unwrap_or_default().chars().take(1200).collect(),
        download_url: setup_asset.map(|a| a.browser_download_url.clone()),
        expected_sha256,
        size_bytes: setup_asset.map(|a| a.size).unwrap_or(0),
        release_url: release.html_url,
    })
}

pub async fn download_and_launch_installer(
    app: &AppHandle,
    data_dir: &Path,
    download_url: &str,
    expected_sha256: &str,
    version: &str,
) -> Result<(), String> {
    let url = validate_trusted_update_url(download_url)?;
    let expected = expected_sha256.trim().to_ascii_lowercase();
    if expected.len() != 64 || !expected.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("HASH_MISSING: valid SHA-256 checksum is required to self-update".to_string());
    }

    let safe_ver: String = version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
        .collect();
    let updates_dir = data_dir.join("updates");
    fs::create_dir_all(&updates_dir).map_err(|e| format!("IO_ABORT: {e}"))?;
    let part_path = updates_dir.join(format!("GitArcade-setup-{safe_ver}.exe.part"));
    let final_path = updates_dir.join(format!("GitArcade-setup-{safe_ver}.exe"));
    let _ = fs::remove_file(&part_path);

    let _ = app.emit(
        "app-update-progress",
        AppUpdateProgress {
            stage: "downloading".to_string(),
            downloaded_bytes: 0,
            total_bytes: 0,
            message: Some("Descargando actualización...".to_string()),
        },
    );

    let client = build_safe_http_client(180)?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("NETWORK_ABORT: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("NETWORK_ABORT: HTTP {}", resp.status()));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut file = File::create(&part_path).map_err(|e| format!("IO_ABORT: {e}"))?;

    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| {
            let _ = fs::remove_file(&part_path);
            format!("NETWORK_ABORT: {e}")
        })?;
        file.write_all(&chunk).map_err(|e| {
            let _ = fs::remove_file(&part_path);
            format!("IO_ABORT: {e}")
        })?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;
        let _ = app.emit(
            "app-update-progress",
            AppUpdateProgress {
                stage: "downloading".to_string(),
                downloaded_bytes: downloaded,
                total_bytes,
                message: None,
            },
        );
    }
    drop(file);

    let actual = hex::encode(hasher.finalize());
    if actual != expected {
        let _ = fs::remove_file(&part_path);
        return Err(SecurityError::HashMismatch { expected, actual }.to_string());
    }

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    fs::rename(&part_path, &final_path).map_err(|e| format!("IO_ABORT: {e}"))?;

    let _ = app.emit(
        "app-update-progress",
        AppUpdateProgress {
            stage: "launching".to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total_bytes.max(downloaded),
            message: Some("Instalando actualización...".to_string()),
        },
    );

    Command::new(&final_path)
        .spawn()
        .map_err(|e| format!("PERMISSION_DENIED: failed to start installer ({e})"))?;

    // Exit current instance cleanly so NSIS can replace the executable without file locks.
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_correctly() {
        assert!(is_newer_version("0.1.3", "0.1.4"));
        assert!(is_newer_version("0.1.3", "v0.2.0"));
        assert!(is_newer_version("0.1.3", "1.0.0"));
        assert!(!is_newer_version("0.1.3", "0.1.3"));
        assert!(!is_newer_version("0.2.0", "0.1.9"));
    }

    #[test]
    fn allows_only_trusted_github_update_hosts() {
        assert!(validate_trusted_update_url(
            "https://github.com/CristianContrerasC/GitArcade/releases/download/v0.1.4/GitArcade-setup.exe"
        )
        .is_ok());
        assert!(validate_trusted_update_url("https://objects.githubusercontent.com/file.exe").is_ok());
        assert!(validate_trusted_update_url("https://evil.example.com/GitArcade-setup.exe").is_err());
        assert!(validate_trusted_update_url("http://github.com/a/b").is_err());
    }

    #[test]
    fn parses_sha256sums_correctly() {
        let hash = "a".repeat(64);
        let text = format!("{hash}  GitArcade-setup.exe\n{}  GitArcade.msi\n", "b".repeat(64));
        assert_eq!(parse_sha256_sums(&text, "GitArcade-setup.exe"), Some(hash));
        assert_eq!(parse_sha256_sums(&text, "missing.exe"), None);
    }
}
