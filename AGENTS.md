# Instrucciones Obligatorias para Agentes — GitArcade (`C:\dev\GitArcade`)

Antes de modificar cualquier carpeta del repositorio:

1. **Identifica la carpeta por su ID (`GA-DOM-*`):** consulta `.folder-meta.json`, `PROJECT_NOTES.md` y `telemetry/folder-index.json`.
2. **Cumple el Reglamento Interno:** lee `docs/internal-rules.md` (ciclo espiral, máx. 3 intentos, separación estricta de dominios, API-only sin `git clone`, cero ejecución de binarios de terceros).
3. **Lista Negra cada 30 días (`catalog/blacklist.json`):** verifica siempre antes de curar juegos; revisión solo lectura con `npm.cmd run review:blacklist -w @gitarcade/ingestion`. Prohibido desbloquear sin aprobación explícita de `@CristianContrerasC`.
4. **Cero logs de arreglos/correcciones en `PROJECT_NOTES.md`:** las notas de carpeta guardan únicamente nomenclatura e invariantes permanentes.
5. **Emite siempre telemetría estructurada (retención 5 años, cadena `SHA-256`):**
   ```powershell
   npm.cmd run telemetry:log -- --folder GA-DOM-XXX --agent <id> --type <tipo> --severity <nivel> --fn <funcion-critica> --risk <0-100> --impact <0-100> --trend <improving|stable|degrading|critical_drift> --summary "<resumen>"
   ```
   Valida siempre con `npm.cmd run check` antes de confirmar cambios.
