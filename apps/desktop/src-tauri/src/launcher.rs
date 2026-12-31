use std::path::Path;
use std::process::Command;

use crate::registry::InstalledGame;
use crate::security::{ensure_contained, verify_sha256};

/// Strictly refuses launching any third-party executable unless:
/// 1) the user explicitly confirmed launch,
/// 2) canonical path stays inside the managed install directory,
/// 3) current on-disk SHA-256 matches the recorded hash.
pub fn validate_and_spawn(
    install_root: &Path,
    game: &InstalledGame,
    confirmed_by_user: bool,
) -> Result<(), String> {
    if !confirmed_by_user && !game.confirmed_by_user {
        return Err(
            "USER_CONFIRMATION_REQUIRED: explicit confirmation is required before running third-party binaries."
                .to_string(),
        );
    }

    let games_root = install_root.join("games");
    let exe_path = ensure_contained(&games_root, Path::new(&game.entrypoint))
        .map_err(|e| e.to_string())?;

    verify_sha256(&exe_path, &game.sha256).map_err(|e| e.to_string())?;

    let working_dir = exe_path.parent().unwrap_or(&games_root);
    Command::new(&exe_path)
        .current_dir(working_dir)
        .spawn()
        .map_err(|e| format!("PERMISSION_DENIED: failed to launch binary ({e})"))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn refuses_unconfirmed_execution() {
        let dir = tempdir().unwrap();
        let game = InstalledGame {
            id: "github:a/b".to_string(),
            slug: "demo".to_string(),
            title: "Demo".to_string(),
            version: "1.0.0".to_string(),
            install_path: dir.path().join("games/demo").to_string_lossy().to_string(),
            entrypoint: dir.path().join("games/demo/demo.exe").to_string_lossy().to_string(),
            sha256: "0".repeat(64),
            confirmed_by_user: false,
            installed_at: "0".to_string(),
            source_mode: "github_oss".to_string(),
        };
        let err = validate_and_spawn(dir.path(), &game, false).unwrap_err();
        assert!(err.contains("USER_CONFIRMATION_REQUIRED"));
    }

    #[test]
    fn refuses_tampered_binary() {
        let dir = tempdir().unwrap();
        let game_dir = dir.path().join("games/demo");
        fs::create_dir_all(&game_dir).unwrap();
        let exe = game_dir.join("demo.exe");
        fs::write(&exe, b"tampered").unwrap();

        let game = InstalledGame {
            id: "github:a/b".to_string(),
            slug: "demo".to_string(),
            title: "Demo".to_string(),
            version: "1.0.0".to_string(),
            install_path: game_dir.to_string_lossy().to_string(),
            entrypoint: exe.to_string_lossy().to_string(),
            sha256: "1".repeat(64),
            confirmed_by_user: true,
            installed_at: "0".to_string(),
            source_mode: "github_oss".to_string(),
        };
        let err = validate_and_spawn(dir.path(), &game, true).unwrap_err();
        assert!(err.contains("HASH_MISMATCH"));
    }
}
