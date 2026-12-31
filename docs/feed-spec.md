# Especificación de Feeds Comunitarios (`feed-spec` v1)

GitArcade soporta **suscripciones a feeds JSON externos** además del catálogo oficial curado. Cualquier comunidad, jam o desarrollador puede publicar su propio catálogo estático siguiendo este formato interoperable.

## Feed de catálogo (`catalog.json`)

```json
{
  "schemaVersion": 1,
  "feedId": "official",
  "name": "GitArcade Official Catalog",
  "generatedAt": "2026-12-31T12:00:00Z",
  "games": [
    {
      "id": "github:owner/repo",
      "slug": "example-game",
      "provider": "github",
      "repo": "owner/repo",
      "title": "Example Game",
      "summary": "Resumen corto del juego.",
      "sourceMode": "itch_github",
      "itchUrl": "https://author.itch.io/example-game",
      "repoUrl": "https://github.com/owner/repo",
      "license": "MIT",
      "freeVerified": true,
      "tags": ["roguelike", "indie"],
      "cover": {
        "source": "github_repo",
        "url": "https://raw.githubusercontent.com/owner/repo/main/cover.png"
      },
      "trust": {
        "hostDigestPresent": true,
        "catalogVerified": true,
        "originFeed": "official"
      },
      "quality": {
        "score": 84,
        "tier": "featured",
        "breakdown": {
          "reception": 32,
          "maintenance": 18,
          "docsLicense": 14,
          "coverAssets": 10,
          "safety": 10
        }
      },
      "releases": [
        {
          "version": "1.2.3",
          "releasedAt": "2026-12-01T00:00:00Z",
          "prerelease": false,
          "notes": "Notas del release.",
          "assets": [
            {
              "name": "ExampleGame-Windows-x64.zip",
              "url": "https://github.com/owner/repo/releases/download/v1.2.3/ExampleGame-Windows-x64.zip",
              "size": 12345678,
              "sha256": "0123456789abcdef...",
              "os": "windows",
              "architecture": "x64",
              "format": "zip",
              "entrypoint": "ExampleGame.exe"
            }
          ]
        }
      ]
    }
  ]
}
```

## Interoperabilidad con JSON Release Feeds simples

Si un servidor publica únicamente un archivo con `{ "releases": [...] }` (sin envoltorio de catálogo), GitArcade puede consumirlo como proveedor `feed:` y marcarlo explícitamente como *Feed externo / No verificado*.

## Reglas de seguridad
- Todas las URLs deben usar `https://` y resolver a direcciones públicas (se bloquean IPs privadas, loopback, link-local y documentación).
- Si `sha256` está ausente, el cliente nunca marcará la insignia `SHA-256 verificado`.
- `entrypoint` debe ser una ruta relativa sin `..` ni prefijos absolutos.
