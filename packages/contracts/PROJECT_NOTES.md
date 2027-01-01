<!-- FOLDER_ID: GA-DOM-001 | CODE: CONTRACTS | NO_FIX_LOGS: TRUE -->
# GA-DOM-001 (CONTRACTS) — Schemas JSON, política de calidad, lista negra y contratos de telemetría

- **Ruta indexada:** `packages/contracts`
- **Criticidad:** `critical`
- **Dominio responsable:** `orquestador`
- **Funciones críticas monitoreadas:** `schema-validation`, `quality-policy`, `blacklist-lock`, `telemetry-contract`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Define la única fuente de verdad para juegos, política de calidad, lista negra y telemetría de agentes.
- Toda validación debe ejecutarse en `scripts/validate.mjs` antes de publicar o indexar.
- Los IDs de carpetas (`GA-DOM-*`) son inmutables para preservar trazabilidad de 5 años.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-001`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-001 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
