# Especificación de Telemetría e Indexación por ID — GitArcade (`investment_5y`)

Sistema de gobernanza y observabilidad en tiempo real para que todos los agentes de IA y colaboradores operen sobre carpetas identificadas por ID, separen las **notas permanentes** de los **logs de correcciones**, y alimenten un **Dashboard en tiempo real** con retención mínima de **5 años (`1825` días)**.

---

## 1. Índice Maestro de Carpetas (`telemetry/folder-index.json`)

| `folderId` | Código | Ruta | Criticidad | Funciones críticas monitoreadas |
| --- | --- | --- | --- | --- |
| `GA-DOM-000` | `ROOT-GOV` | `.` | `high` | `workspace-orchestration`, `ci-cd-gates`, `license-compliance` |
| `GA-DOM-001` | `CONTRACTS` | `packages/contracts` | `critical` | `schema-validation`, `quality-policy`, `blacklist-lock`, `telemetry-contract` |
| `GA-DOM-002` | `CATALOG-DATA` | `catalog` | `high` | `curated-games-integrity`, `blacklist-30d-governance` |
| `GA-DOM-003` | `INGESTION` | `scripts/ingestion` | `high` | `github-api-fetch`, `sha256-digest-resolution`, `quality-scoring` |
| `GA-DOM-004` | `CATALOG-API` | `services/catalog-api` | `critical` | `sqlite-fts5-search`, `realtime-telemetry-sse`, `trend-deviation-detector` |
| `GA-DOM-005` | `DESKTOP-RUST` | `apps/desktop/src-tauri` | `critical` | `ssrf-guard`, `sha256-binary-verify`, `safe-zip-extract`, `self-updater`, `native-webview-isolation` |
| `GA-DOM-006` | `DESKTOP-UI` | `apps/desktop/src` | `high` | `hero-spotlight-cls`, `card-neon-rendering`, `instant-web-launch` |
| `GA-DOM-007` | `WORKFLOWS-CI` | `.github/workflows` | `critical` | `ci-rust-clippy-gate`, `windows-release-signing-sha256` |
| `GA-DOM-008` | `DOCS-ADR` | `docs` | `standard` | `design-system-spec`, `internal-rules-governance` |

Cada carpeta contiene:
- `.folder-meta.json`: identidad, criticidad, funciones críticas y política `noFixLogsInNotes: true` / `retentionYears: 5`.
- `PROJECT_NOTES.md`: encabezado canónico `<!-- FOLDER_ID: GA-DOM-XXX | ... -->` con nomenclatura e invariantes permanentes (validado automáticamente para rechazar `[LOG]`, `FIX_LOG:` o JSONL de correcciones).

---

## 2. Libro Mayor Append-Only a 5 Años (`telemetry/streams/<YYYY>-Q<1..4>.jsonl`)

- Formato JSON Lines particionado por trimestre UTC.
- Cada evento incluye `retentionClass: "investment_5y"`, `expiresAt = timestamp + 1825 días`, métricas de riesgo/impacto/intentos espiral, señal de desvío (`trend.deviationSignal`, `recommendedDeviationAction`) y **cadena criptográfica `SHA-256`** (`prevHash` → `entryHash` sobre JSON canónico con claves ordenadas).
- `npm.cmd run validate:contracts` (y GitHub Actions `CI`) auditan cada eslabón de la cadena y fallan ante cualquier alteración o pérdida de metadatos.

### Uso CLI para Agentes

```powershell
# Emitir un mensaje/log estructurado con metadatos
npm.cmd run telemetry:log -- `
  --folder GA-DOM-006 `
  --agent mi-agente `
  --role cliente-ui `
  --type critical_observation `
  --severity warning `
  --fn hero-spotlight-cls `
  --attempt 1 `
  --risk 62 `
  --impact 88 `
  --trend degrading `
  --deviation true `
  --deviation-action "Bloquear altura del Hero y fijar fondo estático" `
  --summary "Observación concisa para el dashboard."

# Ver resumen consolidado por carpeta
npm.cmd run telemetry:summary
```

---

## 3. API en Tiempo Real para tu Dashboard (`services/catalog-api`)

| Método y Ruta | Descripción |
| --- | --- |
| `GET /v1/telemetry/folders` | Lista `GA-DOM-000..008` con conteo de eventos, observaciones críticas, desvíos activos, riesgo promedio y `healthStatus` (`healthy` / `watch` / `critical`). |
| `GET /v1/telemetry/logs` | Filtros: `folderId`, `severity`, `eventType`, `criticalFunction`, `deviationOnly=true`, `since`, `until` (por defecto hasta **5 años / 1825 días**), `limit`, `offset`. |
| `GET /v1/telemetry/trends?windowDays=1825` | Series por trimestre, tasa de reintentos espiral, ranking de funciones críticas por riesgo/desvíos y lista de alertas `activeDeviationAlerts` con acción recomendada. |
| `POST /v1/telemetry/events` | Ingesta autenticada (`Authorization: Bearer <INGEST_SECRET>`). Verifica `entryHash` `SHA-256`, persiste en SQLite y empuja inmediatamente a clientes SSE. |
| `GET /v1/telemetry/stream` | Stream **Server-Sent Events (`text/event-stream`)** en tiempo real: entrega `event: snapshot` al conectar y `event: telemetry` al instante por cada nuevo evento. |
