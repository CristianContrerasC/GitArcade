# Third-Party Notices

## Alcance de la licencia MIT

La [licencia MIT](LICENSE) de **GitArcade** aplica **exclusivamente** al código fuente, scripts, esquemas, flujos de CI/CD y documentación propios de este repositorio.

**NO cubre ni relicencia:**
- Los juegos de terceros indexados en `catalog/games/` o descargados desde GitHub Releases u otras fuentes externas.
- Las carátulas, capturas, logotipos, música, marcas o archivos ejecutables de dichos juegos.
- Los nombres o marcas registradas de terceros (`Steam`, `Valve`, `itch.io`, `GitHub`, etc.).

Cada juego listado en GitArcade conserva su licencia original (por ejemplo `MIT`, `GPL-3.0`, `Apache-2.0`, `CC-BY-SA`, `Freeware`, etc.), la cual se muestra de forma visible en su ficha antes de descargar o ejecutar.

## Fuentes de datos y estándares de referencia

- **GitHub REST / GraphQL API**: metadatos públicos de repositorios, releases y digests `SHA-256` nativos.
- **Formato interoperable de Release Feeds**: diseñado para compatibilidad con feeds JSON comunitarios (`releases[].assets[]`).
- **Open Source Games List (`Trilarion/opensourcegames`, `CC0-1.0`)**: referencia técnica opcional para el importador `OSGL` desactivado por defecto en el feed oficial `itch.io + GitHub`.
- **Dependencias de software**: verificadas automáticamente en CI (`npm` y `cargo-deny` en Rust; únicamente licencias permisivas/MIT-compatibles incluyendo `CDLA-Permissive-2.0` para el paquete de certificados raíz TLS `webpki-roots`).
