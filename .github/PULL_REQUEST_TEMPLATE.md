## Descripción
Resume brevemente el cambio y el motivo.

## Dominio modificado
- [ ] `packages/contracts/` (Contratos)
- [ ] `catalog/games/` (Solo nueva ficha o actualización declarativa)
- [ ] `scripts/ingestion/` o `.github/workflows/` (CI/CD e Ingesta)
- [ ] `services/catalog-api/` (Backend Node + SQLite)
- [ ] `apps/desktop/` (Cliente Tauri/Rust o UI React)
- [ ] Documentación / Gobernanza

## Checklist de calidad y seguridad
- [ ] Pruebas unitarias / integración ejecutadas y pasando (`npm.cmd run check`).
- [ ] Sin código muerto ni archivos huérfanos.
- [ ] Compatible con la licencia **MIT** (sin dependencias copyleft `GPL`/`AGPL` en el launcher).
- [ ] No se agregaron secretos, tokens ni rutas locales personales.
- [ ] Si se agregan descargas/URLs: se valida HTTPS/SSRF y no se ejecutan binarios de terceros sin `SHA-256` ni confirmación del usuario.
