# Instrucciones Obligatorias para Agentes — GitArcade

Antes de proponer cambios, curar juegos o ejecutar scripts en este repositorio, lee y cumple estrictamente:
- [docs/internal-rules.md](docs/internal-rules.md) (Ciclo en espiral, límite de 3 intentos, separación estricta de dominios, API-only sin `git clone`, seguridad local).
- [catalog/blacklist.json](catalog/blacklist.json) (validado por `packages/contracts/blacklist.schema.json`).

## Política de Lista Negra cada 30 Días (Autoridad Exclusiva del Gran Administrador)
1. **Verificación previa:** Nunca propongas ni crees entradas en `catalog/games/` cuyo `slug` o `repo` aparezca en `catalog/blacklist.json` (incluye `lucas-chess` / `lukasmonk/lucaschessR2` y los casos legales bloqueados).
2. **Revisión de solo lectura cada 30 días:** Cuando una entrada alcance `nextReviewAt` (intervalo fijo `reviewIntervalDays: 30`), revísala únicamente vía API de GitHub (`npm.cmd run review:blacklist -w @gitarcade/ingestion`) para reportar si hubo cambios positivos.
3. **Prohibición absoluta de auto-desbloqueo (`autoUnblockAllowed: false`):** Ningún agente ni automatización puede quitar juegos de `catalog/blacklist.json` ni promoverlos a `catalog/games/`, aunque detecte cambios positivos. **Solo el Gran Administrador (`@CristianContrerasC`) puede dar visto bueno explícito.**
