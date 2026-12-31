# ADR-0001: Arquitectura por Capas, Licencia MIT y Política de Catálogo Oficial

- **Fecha:** 2026-12-31
- **Estado:** Aceptado

## Contexto
Se requiere construir **GitArcade**, un launcher de escritorio para PC (licencia MIT, repositorio público abierto a contribuciones) que recopile juegos gratuitos de alta calidad y buena recepción desde `itch.io` + `GitHub Releases`, con instalación verificada y ejecución segura.

## Decisiones
1. **Cliente:** Tauri v2 + Rust + React/TypeScript/Vite (binario ligero, bajo uso de RAM y WebView2 nativo en Windows).
2. **Backend y Feed:** Feed estático interoperable `catalog.json` generado por GitHub Actions (costo $0 desde el día 1) + servicio `services/catalog-api/` en **Node.js 24 + TypeScript + SQLite/FTS5** (patrón repositorio listo para evolucionar a Cloudflare Workers + D1/R2 o Supabase).
3. **Identidad multi-forja:** claves canónicas `provider:owner/repo` y formato `releases[].assets[]` compatible con JSON release feeds comunitarios.
4. **Licencia:** MIT únicamente para el código propio de GitArcade; los juegos y carátulas de terceros conservan su licencia original (`THIRD_PARTY_NOTICES.md`).
5. **Alcance del catálogo v0.1:**
   - El feed oficial prioriza entradas verificadas con `itch.io + GitHub Releases` (`sourceMode: "itch_github"`) y también distingue claramente juegos open-source gratuitos de alta calidad con releases Windows en GitHub (`sourceMode: "github_oss"`), dejando el importador `OSGL CC0` (`Trilarion/opensourcegames`) tras el flag `ENABLE_OSGL_IMPORTER=false` por defecto.
6. **Evaluación del caso de referencia `ConchetuFight`:**
   - Al inspeccionar `lextrack/Conchetufight` vía API de GitHub (sin clonar), se confirmó que es un **espejo web** sin releases ejecutables Windows (`assets=0`) y su propio `README.md` aclara que **el juego no está cubierto por la licencia MIT** del repositorio.
   - En cumplimiento de nuestros *Hard Gates* legales y técnicos, **no** se incluye en el catálogo oficial hasta que sus autores originales publiquen un release oficial con licencia explícita.

## Consecuencias
- Seguridad legal y técnica desde `v0.1.0`.
- Cero costos fijos de infraestructura para operar el feed y compilar instaladores Windows vía GitHub Actions.
- Posibilidad de crecer hacia `gitlab:`, `gitea:`/`codeberg:`, parches delta (`bsdiff`) y backend serverless sin romper contratos.
