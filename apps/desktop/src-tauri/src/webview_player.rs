use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::security::validate_remote_url;

pub fn sanitize_window_label(slug: &str) -> Result<String, String> {
    let cleaned: String = slug
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(48)
        .collect();
    let trimmed = cleaned.trim_matches(|c| c == '-' || c == '_');
    if trimmed.is_empty() {
        return Err("INVALID_SLUG: web game window slug cannot be empty".to_string());
    }
    Ok(format!("webgame-{trimmed}"))
}

/// Opens an HTTPS-verified web_playable game in a dedicated native Tauri WebviewWindow.
/// Capabilities (`capabilities/default.json`) remain scoped strictly to `["main"]`,
/// so `webgame-*` windows receive ZERO privileged Tauri IPC access.
#[tauri::command]
pub async fn open_web_game(
    app: AppHandle,
    slug: String,
    title: String,
    url: String,
) -> Result<(), String> {
    let parsed = validate_remote_url(&url).map_err(|e| e.to_string())?;
    let label = sanitize_window_label(&slug)?;

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let safe_title = {
        let t = title.trim();
        if t.is_empty() {
            "GitArcade".to_string()
        } else {
            format!("{t} — GitArcade")
        }
    };

    WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(safe_title)
        .inner_size(1280.0, 760.0)
        .min_inner_size(800.0, 520.0)
        .resizable(true)
        .center()
        .focused(true)
        .build()
        .map_err(|e| format!("WINDOW_ABORT: {e}"))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_valid_and_noisy_slugs() {
        assert_eq!(sanitize_window_label("conchetufight").unwrap(), "webgame-conchetufight");
        assert_eq!(
            sanitize_window_label("  ConchetuFight 3.0!  ").unwrap(),
            "webgame-conchetufight30"
        );
        assert_eq!(
            sanitize_window_label("__my-game_2__").unwrap(),
            "webgame-my-game_2"
        );
    }

    #[test]
    fn rejects_empty_or_symbol_only_slugs() {
        assert!(sanitize_window_label("").is_err());
        assert!(sanitize_window_label("   ").is_err());
        assert!(sanitize_window_label("---___").is_err());
        assert!(sanitize_window_label("!@#$%").is_err());
    }

    #[test]
    fn truncates_overlong_slugs_safely() {
        let long = "a".repeat(80);
        let label = sanitize_window_label(&long).unwrap();
        assert_eq!(label.len(), "webgame-".len() + 48);
    }

    #[test]
    fn accepts_public_https_and_rejects_insecure_or_local_urls() {
        assert!(validate_remote_url("https://conchetufight.cl/jugar/").is_ok());
        assert!(validate_remote_url("http://conchetufight.cl/jugar/").is_err());
        assert!(validate_remote_url("https://localhost/jugar").is_err());
        assert!(validate_remote_url("https://127.0.0.1/jugar").is_err());
        assert!(validate_remote_url("https://192.168.1.10/jugar").is_err());
    }
}
