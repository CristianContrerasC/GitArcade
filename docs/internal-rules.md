# Reglamento Interno — Enjambre de Agentes (GitArcade)

Derivado de la nota fundacional del proyecto y obligatorio para toda automatización, agente o contribución guiada:

## 0. Objetivo General
Coordinar de forma autónoma, escalable y segura el desarrollo y mantenimiento de **GitArcade** (launcher tipo biblioteca visual para PC que conecta juegos de `itch.io` y código libre con lanzamientos en GitHub Releases), garantizando calidad sin intervención manual innecesaria.

## 1. Ciclo de Vida en Espiral (Iteración Continua)
Toda funcionalidad o módulo sigue estrictamente el modelo espiral:
1. **Creación:** desarrollo mínimo del módulo o feature.
2. **Validación:** ejecución inmediata de pruebas unitarias y de integración.
3. **Optimización:** si falla, corregir de forma puntual (**máximo 3 intentos**).
4. **Descarte o Producción:** si tras el intento 3 no pasa las pruebas, **destruir por completo sin dejar código muerto**.

## 2. Límite Estricto de Intentos
- Ningún agente puede reintentar una tarea fallida más de **3 veces consecutivas**.
- Al alcanzar el límite: abortar la rama actual, registrar el error y liberar recursos.

## 3. Separación Estricta de Dominios
- **Orquestador:** planificación, contratos (`packages/contracts/`), asignación y supervisión.
- **Cliente (Tauri/Rust + UI):** `apps/desktop/` — interfaz, ventanas, descargas desde API/Releases y ejecución local segura.
- **Backend (Node 24 + SQLite):** `services/catalog-api/` — metadatos, indexación FTS5 y API REST.
- **CI/CD e Integración (GitHub Actions):** `.github/workflows/` y `scripts/ingestion/` — ingesta API-only, validación y builds ejecutables.

Cruzar límites entre dominios requiere permiso explícito y actualización del contrato.

## 4. Optimización de Recursos
- Consultar endpoints de la API de GitHub (`ETag`/`If-None-Match`, `digest` nativo de assets, GraphQL) en lugar de clonar repositorios completos (`git clone`).

## 5. Seguridad del Entorno Local
- Prohibido automatizar ejecuciones de binarios de terceros sin validación `SHA-256` y confirmación explícita del usuario.
- Ante fallos de permisos, I/O o red: desconectar, limpiar temporales y abortar la acción inmediatamente sin reintentar a la fuerza.

## 6. Carpetas Indexadas por ID, Separación Notas vs. Logs y Retención a 5 Años (Investment-Grade)
- **Índice maestro:** toda carpeta de dominio posee un ID inmutable `GA-DOM-000`..`GA-DOM-008` declarado en `telemetry/folder-index.json`, un manifiesto `.folder-meta.json` y un archivo de notas limpias `PROJECT_NOTES.md`.
- **Prohibición estricta de logs en notas:** `PROJECT_NOTES.md` solo almacena nomenclatura e invariantes permanentes. Queda **prohibido** registrar arreglos, parches o correcciones temporales (`[LOG]`, `FIX_LOG:`, volcados JSONL) dentro de `PROJECT_NOTES.md` — `npm.cmd run validate:contracts` bloquea automáticamente cualquier violación.
- **Libro mayor a 5 años (`investment_5y`):** todo mensaje operativo, corrección, métrica, observación crítica o alerta de desvío de tendencia debe emitirse vía `npm.cmd run telemetry:log -- --folder <GA-DOM-XXX> ...` hacia `telemetry/streams/<YYYY>-Q<Q>.jsonl` (append-only, cadena `SHA-256`, `expiresAt = +1825 días`).
- **Dashboard en tiempo real:** `services/catalog-api` ingesta y transmite estos eventos por SSE (`/v1/telemetry/stream`) y calcula tendencias a 5 años (`/v1/telemetry/trends?windowDays=1825`) para desviar tempranamente regresiones en funciones críticas.

## 6. Lista Negra y Revisión cada 30 Días (Exclusiva del Gran Administrador)
- **Archivo maestro obligatorio:** [`catalog/blacklist.json`](../catalog/blacklist.json) (validado por `packages/contracts/blacklist.schema.json` y `validate.mjs`).
- **Consulta previa obligatoria:** antes de nominar, crear o proponer cualquier archivo en `catalog/games/`, todo agente debe verificar que ni el `slug` ni el `repo` estén listados en `catalog/blacklist.json`.
- **Revisión periódica cada 30 días (solo lectura):** cada **30 días** (`reviewIntervalDays: 30`, fecha `nextReviewAt`), los agentes deben consultar `catalog/blacklist.json` o ejecutar `npm.cmd run review:blacklist -w @gitarcade/ingestion` (API-only, sin `git clone` ni descarga de binarios) para informar si existen cambios positivos (desarchivado, sucesor oficial activo, licencia SPDX explícita o release Windows con `SHA-256`).
- **Candado absoluto del Gran Administrador (`autoUnblockAllowed: false`):** ningún agente, script ni workflow automatizado puede eliminar entradas de `catalog/blacklist.json`, marcar una entrada como aprobada ni añadirla a `catalog/games/` por su cuenta, aunque detecte cambios positivos. Únicamente el **Gran Administrador (`@CristianContrerasC`)** tiene autoridad para dar el visto bueno explícito.
