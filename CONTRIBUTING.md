# Guía para Contribuir a GitArcade

¡Gracias por ayudar a construir **GitArcade**! Hay dos formas principales de contribuir:

## 1. Contribuir juegos al catálogo (sin programar)

1. Verifica que el juego cumpla los **Hard Gates**:
   - Es **100 % gratuito** (sin paywall ni DRM obligatorio).
   - Tiene **releases públicos con ejecutable para Windows** en GitHub Releases (`.zip`, `.exe` o `.msi`).
   - Cuenta con **licencia clara** (open source o freeware explícito de sus autores originales; **no** se aceptan mirrors no autorizados ni dumps sin permiso).
   - Tiene enlace oficial en `itch.io` para el feed oficial `itch_github` (o se etiqueta como `github_oss` para futuras vistas/feeds).
2. Abre un Issue usando **Nominar juego**, o envía un Pull Request añadiendo un único archivo `catalog/games/<slug>.json` siguiendo `packages/contracts/game-entry.schema.json`.
3. CI validará el esquema, URLs HTTPS, existencia del release Windows, digest `SHA-256` y puntaje de calidad **sin ejecutar nunca el binario**.

## 2. Contribuir código

### Separación estricta de dominios
Cada PR debe mantenerse enfocado en un único dominio salvo aprobación explícita en el contrato:
- `packages/contracts/` — esquemas, tipos y política de calidad (contratos compartidos).
- `scripts/ingestion/` y `.github/workflows/` — descubrimiento API-only, curación y CI/CD.
- `services/catalog-api/` — API de metadatos y SQLite/FTS5.
- `apps/desktop/` — cliente Tauri v2 (Rust) e interfaz React/TypeScript.

### Ciclo en espiral y calidad
1. **Crear** la funcionalidad mínima necesaria.
2. **Validar** de inmediato con pruebas unitarias y de integración (`npm.cmd test`, `cargo test`, `cargo clippy`).
3. **Corregir** con un límite de 3 iteraciones consecutivas sobre un módulo fallido.
4. **Producción o descarte:** no dejar código muerto, archivos huérfanos ni funciones deshabilitadas sin uso.

### Reglas de seguridad y licencias
- **Licencia MIT:** toda contribución nueva se aporta bajo la licencia [MIT](LICENSE). No agregues dependencias `GPL`/`AGPL` al launcher (CI valida licencias).
- **API-first:** los scripts nunca deben hacer `git clone` de repositorios de juegos.
- **Seguridad local:** ningún código debe ejecutar binarios de terceros sin validación `SHA-256` y confirmación explícita del usuario; las descargas en Rust deben pasar por la guardia HTTPS/SSRF.
- **PRs desde forks:** `ci.yml` nunca recibe secretos y está prohibido usar `pull_request_target` con código no confiable.

### Antes de abrir tu PR
```powershell
npm.cmd run check
```
Asegúrate de completar la plantilla de Pull Request y, opcionalmente, firmar tus commits con DCO (`git commit -s`).
