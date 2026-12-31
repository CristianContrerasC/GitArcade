# Arquitectura por Capas — GitArcade

GitArcade sigue una arquitectura modular en 5 capas con separación estricta de dominios y cero acoplamiento entre la interfaz, el almacenamiento de metadatos y la descarga/ejecución local.

```mermaid
flowchart TB
    L0["Capa 0: packages/contracts (Schemas, OpenAPI, Policy, Tipos)"]
    L1["Capa 1: scripts/ingestion + catalog/games (API-only, ETag, Digest Nativo, Scorer)"]
    L2["Capa 2: services/catalog-api (Node 24 + TS + SQLite/FTS5)"]
    L3["Capa 3: apps/desktop/src-tauri (Tauri v2 / Rust: SSRF, Keyring, SHA-256, Safe Unzip)"]
    L4["Capa 4: apps/desktop/src (React + TS + Vite UI)"]
    L5["Capa 5: .github/workflows/release.yml (Windows MSI/NSIS/Portable + SHA256SUMS)"]

    L0 -.-> L1
    L0 -.-> L2
    L0 -.-> L3
    L0 -.-> L4
    L1 -->|"catalog.json ($0 feed)"| L4
    L1 -.->|"sync"| L2
    L2 -.->|"REST + FTS5"| L4
    L4 <--> L3
    L5 --> L4
```

## Principios arquitectónicos

1. **IDs canónicos multi-forja:** todo juego se identifica como `provider:owner/repo` (`github:owner/repo` hoy; extensible a `gitlab:`, `gitea:`/`codeberg:` y `feed:` sin migrar el registro local).
2. **Interoperabilidad de feeds:** la sección `releases[]` sigue un formato compatible con *JSON release feeds* estándar (`version`, `releasedAt`, `prerelease`, `notes`, `assets[]`).
3. **Tres insignias de confianza separadas:**
   - `host_digest_present` (*SHA-256 verificado* del digest nativo o calculado).
   - `catalog_verified` (*Curado por catálogo oficial*).
   - `origin_feed` (`official` vs `community` / *Feed externo no oficial*).
4. **Cero proxy de binarios:** GitArcade indexa metadatos y manifiestos; los ejecutables se descargan directamente desde el host de releases (GitHub Releases) con validación HTTPS/SSRF.
5. **Feed estático primero + API opcional:** el ejecutable funciona sin depender de un servidor levantado (`catalog.json` en GitHub Releases), mientras `services/catalog-api/` provee búsqueda avanzada FTS5 y una ruta de evolución limpia hacia Cloudflare Workers + D1/R2 o Supabase.
