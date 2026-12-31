# GitArcade

**Launcher de escritorio open source (licencia MIT) para descubrir, instalar, verificar y lanzar juegos gratuitos de alta calidad desde GitHub Releases y páginas de itch.io.**

> Proyecto independiente. No está afiliado, patrocinado ni respaldado por Valve/Steam, itch.io ni GitHub.

## ¿Qué hace distinto a GitArcade?

- **Ligero y nativo (Tauri v2 + Rust):** instalador compacto y bajo consumo de RAM frente a launchers basados en Chromium/Electron.
- **Curación transparente de calidad (0–100):** prioriza juegos gratuitos con buena recepción pública, mantenimiento activo, licencia clara y ejecutables listos para Windows.
- **Seguridad verificable antes de ejecutar:**
  - Prioriza el digest `SHA-256` nativo publicado por GitHub Releases.
  - Distingue claramente **3 insignias independientes**: *SHA-256 verificado*, *Curado por catálogo oficial* y *Feed comunitario externo*.
  - Descompresión protegida contra *Zip-Slip*, guardia **HTTPS/SSRF**, tokens opcionales guardados en el *keychain* del sistema operativo y **confirmación explícita del usuario antes del primer lanzamiento**.
- **Sin servidor obligatorio en v1:** el cliente funciona desde el primer día leyendo el feed estático `catalog.json` publicado por GitHub Actions (costo $0), y el repositorio incluye además `services/catalog-api/` (Node 24 + SQLite + FTS5) para búsqueda avanzada o *self-hosting*.
- **Interoperable y multi-forja desde el diseño:** usa IDs canónicos `provider:owner/repo` (`github:` hoy, preparado para `gitlab:`, `gitea:`/`codeberg:` y `feed:`), soporta suscripciones a feeds JSON comunitarios externos y publica un formato `releases[]` estándar.

## Descargar (Windows)

Visita la página de **[Releases](https://github.com/CristianContrerasC/GitArcade/releases)** y descarga:

- `GitArcade-setup.exe` — instalador NSIS (no requiere privilegios de administrador).
- `GitArcade.msi` — instalador MSI estándar.
- `GitArcade-portable.zip` — versión portátil sin instalación.
- `SHA256SUMS.txt` — huellas para verificar tu descarga en PowerShell:

```powershell
Get-FileHash .\GitArcade-setup.exe -Algorithm SHA256
```

> **Nota sobre Windows SmartScreen:** Mientras el proyecto no cuente con certificado de firma comercial (EV/OV), Windows puede mostrar un aviso en la primera ejecución. Verifica siempre el hash contra `SHA256SUMS.txt` antes de instalar.

## Arquitectura por capas

| Capa | Ruta | Descripción |
| :--- | :--- | :--- |
| **0. Contratos y Gobernanza** | `packages/contracts/`, `docs/` | JSON Schemas v1, OpenAPI 3.1, `quality-policy.json`, `feed-spec.md` y Reglamento Interno |
| **1. Descubrimiento e Ingesta** | `catalog/games/`, `scripts/ingestion/` | Ingesta API-only (`ETag`/digest nativo, sin `git clone`), scorer 0–100 y generador `catalog.json` |
| **2. Backend de Metadatos** | `services/catalog-api/` | Node 24 + TypeScript + SQLite/FTS5 (opcional / self-host / futuro D1 o Supabase) |
| **3. Núcleo Local Seguro** | `apps/desktop/src-tauri/` | Tauri v2 / Rust: `github` + `feed` providers, SSRF guard, keyring, `SHA-256`, `safe unzip`, rollback y lanzador |
| **4. Interfaz Visual** | `apps/desktop/src/` | React + TypeScript + Vite: Explorar, Ficha, Biblioteca, Descargas y Configuración offline |
| **5. Distribución Ejecutable** | `.github/workflows/release.yml` | Builds reproducibles Windows (`.exe`, `.msi`, `portable.zip`) + `SHA256SUMS.txt` |

## Desarrollo local

**Requisitos:** Node.js `>= 22` (probado en `v24.20.0`) y `git`. Para compilar el ejecutable de escritorio en local: Rust (`rustup`) + Visual Studio Build Tools (MSVC + Windows SDK). En Windows con PowerShell restringido, usa `npm.cmd`.

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
```

- API local de catálogo (opcional): `npm.cmd run dev -w @gitarcade/catalog-api`
- Ingesta en seco (sin escribir secretos): `npm.cmd run dry-run -w @gitarcade/ingestion`
- App UI en navegador (modo preview): `npm.cmd run dev -w @gitarcade/desktop`
- App de escritorio Tauri (requiere Rust): `npm.cmd run tauri:dev -w @gitarcade/desktop`

## Contribuir

- **¿Quieres proponer un juego gratis de alta calidad?** Abre un Issue con la plantilla **Nominar juego** o envía un PR agregando `catalog/games/<slug>.json`.
- **¿Quieres contribuir código?** Lee [CONTRIBUTING.md](CONTRIBUTING.md), [docs/architecture.md](docs/architecture.md) y [docs/internal-rules.md](docs/internal-rules.md).
- **¿Encontraste una vulnerabilidad o un juego comprometido?** Lee [SECURITY.md](SECURITY.md).

## Licencia

El código de **GitArcade** se distribuye bajo la **[licencia MIT](LICENSE)**. Los juegos y carátulas indexados conservan sus licencias originales; consulta [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
