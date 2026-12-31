use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledGame {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub version: String,
    pub install_path: String,
    pub entrypoint: String,
    pub sha256: String,
    pub confirmed_by_user: bool,
    pub installed_at: String,
    pub source_mode: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryData {
    pub install_dir: Option<String>,
    pub games: BTreeMap<String, InstalledGame>,
}

pub struct LocalRegistry {
    path: PathBuf,
}

impl LocalRegistry {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    pub fn load(&self) -> io::Result<RegistryData> {
        if !self.path.exists() {
            return Ok(RegistryData::default());
        }
        let raw = fs::read_to_string(&self.path)?;
        let data = serde_json::from_str(&raw)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
        Ok(data)
    }

    /// Atomic save: write to temp file in same directory, then rename.
    pub fn save(&self, data: &RegistryData) -> io::Result<()> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)?;
        }
        let tmp = self.path.with_extension("json.tmp");
        let payload = serde_json::to_string_pretty(data)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
        fs::write(&tmp, payload)?;
        if self.path.exists() {
            let _ = fs::remove_file(&self.path);
        }
        fs::rename(&tmp, &self.path)?;
        Ok(())
    }

    pub fn upsert(&self, game: InstalledGame) -> io::Result<()> {
        let mut data = self.load()?;
        data.games.insert(game.slug.clone(), game);
        self.save(&data)
    }

    pub fn remove(&self, slug: &str) -> io::Result<Option<InstalledGame>> {
        let mut data = self.load()?;
        let removed = data.games.remove(slug);
        self.save(&data)?;
        Ok(removed)
    }

    pub fn effective_install_dir(&self, default_dir: &Path) -> io::Result<PathBuf> {
        let data = self.load()?;
        Ok(data
            .install_dir
            .map(PathBuf::from)
            .unwrap_or_else(|| default_dir.to_path_buf()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn saves_and_loads_atomically_by_slug() {
        let dir = tempdir().unwrap();
        let reg = LocalRegistry::new(dir.path().join("registry.json"));
        let game = InstalledGame {
            id: "github:00-Evan/shattered-pixel-dungeon".to_string(),
            slug: "shattered-pixel-dungeon".to_string(),
            title: "Shattered Pixel Dungeon".to_string(),
            version: "v4.0.4".to_string(),
            install_path: dir.path().join("games/spd").to_string_lossy().to_string(),
            entrypoint: "ShatteredPD.exe".to_string(),
            sha256: "a".repeat(64),
            confirmed_by_user: false,
            installed_at: "1767180000".to_string(),
            source_mode: "itch_github".to_string(),
        };
        reg.upsert(game.clone()).unwrap();
        let loaded = reg.load().unwrap();
        assert_eq!(loaded.games.get("shattered-pixel-dungeon"), Some(&game));
        let removed = reg.remove("shattered-pixel-dungeon").unwrap();
        assert_eq!(removed, Some(game));
        assert!(reg.load().unwrap().games.is_empty());
    }
}
