# Reporte de Auditoría UI/UX — GitArcade `v0.2.3`

Fecha: `2027-01-01`  
Referencia de diseño: [design-system.md](./design-system.md) · Paleta oficial [GitHub Brand](https://brand.github.com/foundations/color) · Dirección Xbox Series X / AAA Console OS.

## 1. Skills globales aplicadas (fuera del repositorio)

Descargadas vía `gh api` (sin `git clone`) en `C:\Users\Cristian\.gemini\config\skills\`:

1. `ui-ux-pro-max` (`nextlevelbuilder/ui-ux-pro-max-skill`) — contraste, micro-estados, animación GPU-only y reglas React.
2. `frontend-design` (`anthropics/skills`) — jerarquía editorial, tipografía con intención y contención visual.
3. `claude-design-auditor` (`Ashutos1997/claude-design-auditor-skill`) — radios anidados, elevación, copy orientado al jugador y estados.
4. `rad-spacing` (`nolanperk/rad-spacing`) — ritmo espacial 4pt/8pt y proximidad Gestalt.
5. `audit-design-system` (`edenspiekermann/Skills`) — consistencia de tokens semánticos y eliminación de overrides sueltos.

## 2. Hallazgos críticos corregidos desde la captura de `v0.2.2`

| Defecto reportado | Causa raíz en `v0.2.2` | Solución aplicada en `v0.2.3` |
| --- | --- | --- |
| Esquinas cuadradas visibles al hacer hover en tarjetas del ribbon (p. ej. *The Powder Toy*) | `.ribbon-tile` usaba `all: unset`, `::before` cuadrado giratorio (`inset: -40%`), `transform: scale(1.04)` y `backdrop-filter: blur(6px)` hijo dentro de Chromium/WebView2 | Se creó `.gc-card` (`cards.css`) con reset explícito de `<button>`, `display: block`, `box-sizing: border-box`, `border-radius: 18px`, `clip-path: inset(0 round 18px)`, `overflow: hidden`, `isolation: isolate`, `transform: translate3d(0,0,0)` y borde luminoso en `::after` enmascarado (`mask-composite: exclude`). Se eliminó `::before` cuadrado. |
| Costura horizontal de desenfoque en la parte inferior de las tarjetas | `.ribbon-info` aplicaba `backdrop-filter: blur(6px)` sobre una caja rectangular sin máscara | Cero `backdrop-filter` en `cards.css`. Se reemplazó por un *scrim* óptico de 5 paradas (`--surface-scrim-card`), dejando el 55–62 % superior de la portada nítido y vibrante. |
| Transición brusca entre tarjetas y cambio inmediato del Hero al rozar con el mouse | Hover de `420ms` con `animation: ghFocusGlow infinite`, `max-height` para CTA y cambio instantáneo de `focusedSlug` en `onMouseEnter` | Se calibraron duraciones sedosas (`--dur-card-hover: 720ms`, `--dur-art-pan: 1150ms`, `--dur-cta-glide: 680ms` con `grid-template-rows: 0fr → 1fr`, `--dur-hero-crossfade: 900ms`, `--ease-natural: cubic-bezier(0.16, 1, 0.3, 1)`), y se integró `createHoverIntent(165, ...)` para evitar parpadeos al cruzar rápido el ribbon. |
| Encabezado Hero genérico (4 píldoras multicolores y círculo verde `91.2 PTS`) | Mezcla de tonos competidores y chip circular que rompía la lectura editorial | `HeroSpotlight.tsx` + `hero.css` introducen el **carril editorial** (baliza esmeralda `6px` + kicker `DESTACADO` / `SELECCIÓN CURADA` + divisor fino + plataforma + géneros *Title Case*) y el **Glass Score Crest** facetado (`ÍNDICE DE CALIDAD`, cifra tabular `/100`, barra GPU `scaleX` de `2px`). |
| Cabecera del modal y scrollbars nativos desalineados | `.modal-header-bar` repetía el `.score-ring` redondo y el scrollbar usaba estilo estándar | `modal-header-bar` adopta `.hero-rail` y `.hero-score-crest`; scrollbars oscuros sutiles estilizados en `styles.css` (`html`, `.modal`, `.quick-ribbon`, `.media-thumbs`). |
| Juegos `web_playable` (como *ConchetuFight 3.0*) abrían el navegador externo | `App.tsx` llamaba `openExternal(playUrl)` para todos los enlaces | Nuevo módulo `webview_player.rs` (`async open_web_game` con `WebviewWindowBuilder`, validación `https://` anti-SSRF y **cero IPC privilegiado** porque `capabilities/default.json` sigue limitado a `["main"]`) + `webGameWindow.ts` y `openWebGame` en `tauriBridge.ts`. Copy actualizado a **Jugar al instante** / **Juego directo · Gratuito**. |

## 3. Contraste, accesibilidad y limpieza técnica

- **Contraste WCAG verificado:** `--text-primary` (`16.93:1`), `--text-secondary` (`15.33:1`), `--text-muted` (`7.87:1` sobre `#232925`), `--text-accent` (`12.32:1`) y `--text-on-emerald` sobre `#0fbf3e` (`7.65:1`). No se usa texto claro pequeño sobre `#08872b` (`4.24:1`).
- **Teclado y foco:** todos los controles conservan `:focus-visible` con outline de `2px` esmeralda (interior `offset: -2px` en tarjetas recortadas por `clip-path`).
- **Movimiento reducido:** `@media (prefers-reduced-motion: reduce)` reduce duraciones a `0.01ms` y elimina escalados en hover en `tokens.css`, `hero.css` y `cards.css`.
- **Copy orientado al jugador:** cero hashes `SHA-256`, licencias SPDX ni URLs técnicas en Hero o tarjetas (se mantienen dentro de `<details>` colapsables).
- **Código muerto eliminado:** se purgaron de `styles.css` `@property --angle`, `:root` duplicado, `.hero-stage*`, `.hero-title`, `.hero-desc`, `.hero-actions`, `.score-ring`, `.ribbon-tile*`, `.ribbon-*`, `.game-tile*`, `.tile-*`, `.score-chip*`, `.installed-chip`, `.web-chip`, `@keyframes ribbonSpin`, `@keyframes heroCopyEnter`, `@keyframes ghFocusGlow`, `@keyframes ambientCrossfade`, `@keyframes auroraDriftA` y `@keyframes auroraDriftB`.

## 4. Actualización `v0.2.4` — Fondo estático, `CLS = 0` y difusión neón Wider Spectrum

| Mejora solicitada | Causa raíz en `v0.2.3` | Solución en `v0.2.4` |
| --- | --- | --- |
| Toda la aplicación parecía moverse al pasar el cursor por las tarjetas | `CatalogGridCard` actualizaba `focusedSlug`, remontando `.ambient-art` (`ambientCrossfade` con `scale(1.1 → 1.06)`) detrás de toda la ventana y cambiando la altura del Hero entre títulos de 1 y 2 líneas | Fondo global `.ambient-layer` 100 % estático; solo el ribbon superior actualiza el Hero; altura del Hero fija en desktop (`556px`) y `crossfade` solo por `opacity` (`CLS = 0`). |
| Borde verde + sombra animada difuminada tipo neón con colores corporativos GitHub | `clip-path` en la raíz `.gc-card` recortaba cualquier sombra o resplandor exterior | Arquitectura en 2 capas: `.gc-neon-aura` detrás (doble `blur(18px)`/`blur(28px)`, `conic-gradient` con **GitHub Primary Green + Wider Spectrum**, órbita `9.5s` y transición `1150ms`) + `.gc-surface` estrictamente recortada con borde verde nítido en `::after`. |

