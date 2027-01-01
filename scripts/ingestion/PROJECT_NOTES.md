<!-- FOLDER_ID: GA-DOM-003 | CODE: INGESTION | NO_FIX_LOGS: TRUE -->
# GA-DOM-003 (INGESTION) — Ingesta API-only de GitHub Releases, digest nativo SHA-256 y scoring

- **Ruta indexada:** `scripts/ingestion`
- **Criticidad:** `high`
- **Dominio responsable:** `ci-ingesta`
- **Funciones críticas monitoreadas:** `github-api-fetch`, `sha256-digest-resolution`, `quality-scoring`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Operación API-only (`ETag`/`If-None-Match`, `digest` nativo de GitHub Releases); cero `git clone`.
- Prioriza releases estables (`!prerelease`) y activos Windows verificables.
- La revisión de lista negra corre en modo solo lectura.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-003`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-003 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
