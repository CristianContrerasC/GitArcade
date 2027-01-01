<!-- FOLDER_ID: GA-DOM-007 | CODE: WORKFLOWS-CI | NO_FIX_LOGS: TRUE -->
# GA-DOM-007 (WORKFLOWS-CI) — Pipelines de GitHub Actions: CI (JS + Rust/Clippy + cargo-deny), ingestión y release

- **Ruta indexada:** `.github/workflows`
- **Criticidad:** `critical`
- **Dominio responsable:** `ci-cd`
- **Funciones críticas monitoreadas:** `ci-rust-clippy-gate`, `windows-release-signing-sha256`
- **Retención de telemetría:** 5 años (`1825` días, clase `investment_5y`)

## Invariantes permanentes
- Ejecuta compuertas automáticas: contratos, typecheck, tests JS/Vitest, `cargo test`, `cargo clippy -D warnings` y `cargo-deny`.
- Los releases de Windows (`NSIS`, `MSI`, portable) siempre generan `SHA256SUMS.txt`.
- Empujar `main` y confirmar `CI` verde antes de etiquetar una versión con cambios Rust.

## Regla estricta de separación (Notas vs. Logs)
Este archivo almacena únicamente **nomenclatura e invariantes estables** de la carpeta `GA-DOM-007`.
Está **estrictamente prohibido** escribir notas de arreglos, parches o correcciones temporales aquí.

Para dejar mensajes al dashboard en tiempo real (con metadatos, riesgo y desvío de tendencias), usa:

```powershell
npm.cmd run telemetry:log -- --folder GA-DOM-007 --agent <agente> --type <tipo> --severity <nivel> --fn <funcion-critica> --summary "<mensaje>"
```
