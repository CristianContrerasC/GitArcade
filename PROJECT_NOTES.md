<!-- FOLDER_ID: GA-DOM-000 | CODE: ROOT-GOV | NO_FIX_LOGS: TRUE -->
# GA-DOM-000 (ROOT-GOV) — Gobernanza raíz y orquestación del monorepo

- **Ruta indexada:** `.`
- **Criticidad:** `high`
- **Dominio responsable:** `orquestador`
- **Funciones críticas monitoreadas:** `workspace-orchestration`, `ci-cd-gates`, `license-compliance`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Orquesta workspaces (`contracts`, `ingestion`, `catalog-api`, `desktop`) con `npm.cmd run check`.
- Conserva licencia MIT exclusivamente para el código del launcher; cada juego mantiene su licencia original.
- Prohibido incorporar skills de terceros, secretos o binarios `releases/` en git.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-000`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-000 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
