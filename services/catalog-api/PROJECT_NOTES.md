<!-- FOLDER_ID: GA-DOM-004 | CODE: CATALOG-API | NO_FIX_LOGS: TRUE -->
# GA-DOM-004 (CATALOG-API) — Backend Node 24 + SQLite/FTS5, SSE en tiempo real y detector de tendencias a 5 años

- **Ruta indexada:** `services/catalog-api`
- **Criticidad:** `critical`
- **Dominio responsable:** `backend-api`
- **Funciones críticas monitoreadas:** `sqlite-fts5-search`, `realtime-telemetry-sse`, `trend-deviation-detector`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Provee búsqueda FTS5 de catálogo y endpoints `/v1/telemetry/*` (REST + SSE en tiempo real).
- Retiene telemetría estructurada con ventana mínima de 5 años (`1825` días, `investment_5y`).
- Expone señales de desvío (`deviationSignal`) para detectar tendencias en funciones críticas.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-004`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-004 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
