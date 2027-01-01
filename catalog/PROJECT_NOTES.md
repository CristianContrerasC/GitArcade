<!-- FOLDER_ID: GA-DOM-002 | CODE: CATALOG-DATA | NO_FIX_LOGS: TRUE -->
# GA-DOM-002 (CATALOG-DATA) — Entradas curadas de juegos y lista negra maestra con revisión cada 30 días

- **Ruta indexada:** `catalog`
- **Criticidad:** `high`
- **Dominio responsable:** `curador-catalogo`
- **Funciones críticas monitoreadas:** `curated-games-integrity`, `blacklist-30d-governance`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Contiene `games/*.json` validados contra `game-entry.schema.json` y `blacklist.json`.
- Bloqueo manual obligatorio en lista negra (`autoUnblockAllowed: false`, revisión cada 30 días).
- Ningún agente puede desbloquear o agregar juegos bloqueados sin visto bueno de `@CristianContrerasC`.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-002`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-002 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
