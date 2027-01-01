<!-- FOLDER_ID: GA-DOM-008 | CODE: DOCS-ADR | NO_FIX_LOGS: TRUE -->
# GA-DOM-008 (DOCS-ADR) — Arquitectura, ADRs, sistema de diseño, auditorías UX y reglamentos internos

- **Ruta indexada:** `docs`
- **Criticidad:** `standard`
- **Dominio responsable:** `documentacion`
- **Funciones críticas monitoreadas:** `design-system-spec`, `internal-rules-governance`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Mantiene arquitectura, ADRs, sistema de diseño, auditoría UX y reglamento interno.
- Las decisiones vigentes deben reflejar el comportamiento real del código.
- No mezclar bitácoras de depuración o logs de parches en documentos permanentes de referencia.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-008`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-008 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
