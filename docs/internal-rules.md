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
