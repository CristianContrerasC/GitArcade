<!-- FOLDER_ID: GA-DOM-006 | CODE: DESKTOP-UI | NO_FIX_LOGS: TRUE -->
# GA-DOM-006 (DESKTOP-UI) — Interfaz React/TS/Vite: Hero editorial, tarjetas neón, CLS=0 y lanzador instantáneo

- **Ruta indexada:** `apps/desktop/src`
- **Criticidad:** `high`
- **Dominio responsable:** `cliente-ui`
- **Funciones críticas monitoreadas:** `hero-spotlight-cls`, `card-neon-rendering`, `instant-web-launch`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Paleta oficial GitHub Brand (Primary Green + Wider Spectrum) con copy orientado al jugador.
- Fondo global estático y altura de Hero fija en escritorio (`CLS = 0`).
- Tarjetas en 2 capas: `.gc-neon-aura` (difusión exterior) + `.gc-surface` (recorte estricto `18px`).

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-006`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-006 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
