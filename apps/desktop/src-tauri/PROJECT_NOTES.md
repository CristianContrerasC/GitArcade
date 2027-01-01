<!-- FOLDER_ID: GA-DOM-005 | CODE: DESKTOP-RUST | NO_FIX_LOGS: TRUE -->
# GA-DOM-005 (DESKTOP-RUST) — Runtime Tauri v2/Rust: seguridad SSRF, SHA-256, unzip seguro, updater y WebviewWindow

- **Ruta indexada:** `apps/desktop/src-tauri`
- **Criticidad:** `critical`
- **Dominio responsable:** `cliente-rust`
- **Funciones críticas monitoreadas:** `ssrf-guard`, `sha256-binary-verify`, `safe-zip-extract`, `self-updater`, `native-webview-isolation`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Ejecución local segura con validación SSRF HTTPS, verificación `SHA-256` y extracción ZIP anti Zip-Slip.
- Auto-actualizador restringido a hosts confiables de GitHub con verificación `SHA-256` previa.
- Las ventanas nativas `webgame-*` permanecen sin acceso IPC (`capabilities/default.json` solo para `["main"]`).

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-005`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-005 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
