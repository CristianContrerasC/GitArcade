# Política de Seguridad

## Reportar una vulnerabilidad en GitArcade

Por favor **no** abras un Issue público para vulnerabilidades de seguridad ni para alertar sobre binarios comprometidos. Usa **GitHub Private Vulnerability Reporting** (`Security → Advisories → Report a vulnerability`) en `CristianContrerasC/GitArcade`.

Incluye:
- Versión de GitArcade y sistema operativo.
- Pasos para reproducir el problema.
- Impacto estimado (SSRF, Zip-Slip, bypass de `SHA-256`, ejecución no confirmada, etc.).

## Reportar un juego malicioso o comprometido

Si sospechas que un juego listado en `catalog/games/` contiene malware o fue comprometido:
1. Repórtalo por aviso privado de seguridad indicando el ID `provider:owner/repo`, versión/tag afectado y evidencia (hash `SHA-256` o análisis).
2. El juego pasará a estado `quarantine` de inmediato y se removerá del feed oficial en el siguiente ciclo de `catalog-ingest.yml`.

## Modelo de confianza de GitArcade

1. **GitArcade no audita el código fuente completo de cada juego de terceros.**
2. El launcher distingue explícitamente:
   - **`SHA-256 verificado`**: el archivo descargado coincide con el digest publicado por el host o el catálogo.
   - **`Curado por catálogo oficial`**: la entrada pasó los controles automáticos y revisión de inclusión en `catalog/games/`.
   - **`Feed externo / No verificado`**: proviene de una suscripción comunitaria añadida por el usuario.
3. **Protecciones activas en el cliente:** solo HTTPS (sin IPs privadas/loopback/SSRF), extracción protegida contra Zip-Slip y tamaño excesivo, verificación `SHA-256` previa al lanzamiento, confirmación explícita en primer arranque y tokens guardados exclusivamente en el *keychain* del sistema operativo.
