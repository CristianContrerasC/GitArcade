use std::fs::{self, File};
use std::io::{self, Read};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Component, Path, PathBuf};

use sha2::{Digest, Sha256};
use thiserror::Error;
use url::Url;
use zip::ZipArchive;

pub const MAX_UNCOMPRESSED_BYTES: u64 = 2 * 1024 * 1024 * 1024; // 2 GiB
pub const MAX_ZIP_ENTRIES: usize = 25_000;

#[derive(Debug, Error)]
pub enum SecurityError {
    #[error("INSECURE_URL: only https:// URLs are permitted ({0})")]
    InsecureUrl(String),
    #[error("SSRF_BLOCKED: host or IP address is not allowed ({0})")]
    SsrfBlocked(String),
    #[error("HASH_MISMATCH: expected {expected}, got {actual}")]
    HashMismatch { expected: String, actual: String },
    #[error("ZIP_SLIP: unsafe archive path rejected ({0})")]
    ZipSlip(String),
    #[error("ZIP_TOO_LARGE: archive exceeds safety limit ({0})")]
    ZipTooLarge(String),
    #[error("PATH_ESCAPE: target path escapes managed root")]
    PathEscape,
    #[error("IO_ABORT: {0}")]
    Io(#[from] io::Error),
    #[error("ZIP_ERROR: {0}")]
    Zip(#[from] zip::result::ZipError),
}

fn is_forbidden_ipv4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_unspecified()
        || ip.is_multicast()
        || o[0] == 0
        || (o[0] == 100 && (64..=127).contains(&o[1])) // CGNAT 100.64.0.0/10
        || (o[0] == 192 && o[1] == 0 && o[2] == 2) // TEST-NET-1
        || (o[0] == 198 && o[1] == 51 && o[2] == 100) // TEST-NET-2
        || (o[0] == 203 && o[1] == 0 && o[2] == 113) // TEST-NET-3
}

fn is_forbidden_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_forbidden_ipv4(v4);
    }
    let segs = ip.segments();
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (segs[0] & 0xfe00) == 0xfc00 // fc00::/7 unique local
        || (segs[0] & 0xffc0) == 0xfe80 // fe80::/10 link-local
        || (segs[0] == 0x2001 && segs[1] == 0x0db8) // documentation 2001:db8::/32
}

pub fn validate_remote_url(raw: &str) -> Result<Url, SecurityError> {
    let parsed = Url::parse(raw).map_err(|_| SecurityError::InsecureUrl(raw.to_string()))?;
    if parsed.scheme() != "https" {
        return Err(SecurityError::InsecureUrl(raw.to_string()));
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| SecurityError::InsecureUrl(raw.to_string()))?;
    let lower = host.to_ascii_lowercase();
    if lower == "localhost" || lower.ends_with(".localhost") || lower.ends_with(".local") {
        return Err(SecurityError::SsrfBlocked(host.to_string()));
    }
    if let Ok(ip) = host.trim_matches(|c| c == '[' || c == ']').parse::<IpAddr>() {
        let forbidden = match ip {
            IpAddr::V4(v4) => is_forbidden_ipv4(v4),
            IpAddr::V6(v6) => is_forbidden_ipv6(v6),
        };
        if forbidden {
            return Err(SecurityError::SsrfBlocked(host.to_string()));
        }
    }
    Ok(parsed)
}

pub fn validate_relative_path(raw: &str) -> Result<PathBuf, SecurityError> {
    if raw.is_empty() || raw.contains(':') || raw.starts_with('/') || raw.starts_with('\\') {
        return Err(SecurityError::ZipSlip(raw.to_string()));
    }
    let normalized = raw.replace('\\', "/");
    let mut out = PathBuf::new();
    for comp in Path::new(&normalized).components() {
        match comp {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            _ => return Err(SecurityError::ZipSlip(raw.to_string())),
        }
    }
    if out.as_os_str().is_empty() {
        return Err(SecurityError::ZipSlip(raw.to_string()));
    }
    Ok(out)
}

pub fn sha256_file(path: &Path) -> Result<String, SecurityError> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

pub fn verify_sha256(path: &Path, expected_hex: &str) -> Result<String, SecurityError> {
    let actual = sha256_file(path)?;
    let expected = expected_hex.trim().to_ascii_lowercase();
    if actual != expected {
        return Err(SecurityError::HashMismatch { expected, actual });
    }
    Ok(actual)
}

pub fn safe_extract_zip(archive_path: &Path, dest_dir: &Path) -> Result<Vec<PathBuf>, SecurityError> {
    let file = File::open(archive_path)?;
    let mut archive = ZipArchive::new(file)?;
    if archive.len() > MAX_ZIP_ENTRIES {
        return Err(SecurityError::ZipTooLarge(format!(
            "entry count {} exceeds {}",
            archive.len(),
            MAX_ZIP_ENTRIES
        )));
    }

    fs::create_dir_all(dest_dir)?;
    let mut total_written: u64 = 0;
    let mut extracted_files: Vec<PathBuf> = Vec::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        // Block symlinks stored in ZIP unix mode bits
        if let Some(mode) = entry.unix_mode() {
            if (mode & 0o170000) == 0o120000 {
                return Err(SecurityError::ZipSlip(entry.name().to_string()));
            }
        }

        let rel = validate_relative_path(entry.name())?;
        let target = dest_dir.join(&rel);

        if entry.is_dir() {
            fs::create_dir_all(&target)?;
            continue;
        }

        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }

        let remaining = MAX_UNCOMPRESSED_BYTES.saturating_sub(total_written);
        let mut out = File::create(&target)?;
        let mut limited = (&mut entry).take(remaining + 1);
        let copied = io::copy(&mut limited, &mut out)?;
        if copied > remaining {
            let _ = fs::remove_file(&target);
            return Err(SecurityError::ZipTooLarge(
                "uncompressed content exceeded 2 GiB safety limit".to_string(),
            ));
        }
        total_written += copied;
        extracted_files.push(target);
    }

    Ok(extracted_files)
}

pub fn ensure_contained(root: &Path, candidate: &Path) -> Result<PathBuf, SecurityError> {
    let canon_root = root.canonicalize()?;
    let canon_cand = candidate.canonicalize()?;
    if !canon_cand.starts_with(&canon_root) {
        return Err(SecurityError::PathEscape);
    }
    Ok(canon_cand)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::tempdir;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    #[test]
    fn validates_public_https_and_blocks_ssrf() {
        assert!(validate_remote_url("https://github.com/00-Evan/shattered-pixel-dungeon/releases").is_ok());
        assert!(validate_remote_url("http://github.com/a/b").is_err());
        assert!(validate_remote_url("https://localhost/catalog.json").is_err());
        assert!(validate_remote_url("https://127.0.0.1/catalog.json").is_err());
        assert!(validate_remote_url("https://10.0.0.5/x").is_err());
        assert!(validate_remote_url("https://192.168.1.20/x").is_err());
        assert!(validate_remote_url("https://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_remote_url("https://198.51.100.1/feed.json").is_err());
        assert!(validate_remote_url("https://[::1]/feed.json").is_err());
        assert!(validate_remote_url("https://[fc00::1]/feed.json").is_err());
    }

    #[test]
    fn verifies_sha256_and_rejects_mismatch() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("bin.dat");
        fs::write(&file, b"gitarcade-test").unwrap();
        let hash = sha256_file(&file).unwrap();
        assert!(verify_sha256(&file, &hash).is_ok());
        assert!(matches!(
            verify_sha256(&file, &"0".repeat(64)),
            Err(SecurityError::HashMismatch { .. })
        ));
    }

    #[test]
    fn blocks_zip_slip_traversal() {
        let dir = tempdir().unwrap();
        let zip_path = dir.path().join("evil.zip");
        let f = File::create(&zip_path).unwrap();
        let mut zw = ZipWriter::new(f);
        zw.start_file("../escape.exe", SimpleFileOptions::default()).unwrap();
        zw.write_all(b"evil").unwrap();
        zw.finish().unwrap();

        let dest = dir.path().join("extract");
        assert!(matches!(
            safe_extract_zip(&zip_path, &dest),
            Err(SecurityError::ZipSlip(_))
        ));
    }

    #[test]
    fn extracts_safe_zip_cleanly() {
        let dir = tempdir().unwrap();
        let zip_path = dir.path().join("good.zip");
        let f = File::create(&zip_path).unwrap();
        let mut zw = ZipWriter::new(f);
        zw.start_file("game/Game.exe", SimpleFileOptions::default()).unwrap();
        zw.write_all(b"MZ-dummy").unwrap();
        zw.finish().unwrap();

        let dest = dir.path().join("extract");
        let files = safe_extract_zip(&zip_path, &dest).unwrap();
        assert_eq!(files.len(), 1);
        assert!(dest.join("game/Game.exe").exists());
    }
}
