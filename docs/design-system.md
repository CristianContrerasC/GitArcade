# Sistema de Diseño — GitArcade (`v0.2.4`)

Guía visual y contrato técnico para la interfaz de escritorio (`apps/desktop/`). Combina la paleta oficial de **GitHub Brand** ([brand.github.com/foundations/color](https://brand.github.com/foundations/color)) con la sobriedad, profundidad y fluidez de un sistema operativo de consola **Xbox Series X / AAA**.

---

## 1. Dirección visual y proporción de color (60-30-10)

- **60 % — Base neutra oscura:** `#101411` (`--surface-canvas`) y `#0b100d` (`--surface-deep`) en lugar de negro puro (`#000000`) para evitar fatiga visual.
- **30 % — Superficies elevadas y vidrio:** `#171d19`–`#232925` (`--surface-elevated`, `--surface-card`, `--surface-glass`) con bordes finos (`--border-hairline`, `--border-default`).
- **10 % — Acento esmeralda calibrado:** `#0fbf3e` / `#5fed83` reservados para foco, acción primaria, indicador editorial y barras de calidad. El espectro secundario (`#3094ff`, `#8534f3`, `#583af7`, `#c7a60b`) se usa con contención.
- **Un punto focal por vista:** sin píldoras multicolores compitiendo ni círculos verdes llamativos sobre el arte.

### Contraste verificado (WCAG 2.2)

| Par | Ratio | Nivel | Uso permitido |
| --- | :---: | :---: | --- |
| `--text-primary` (`#f2f5f3`) / `#101411` | `16.93:1` | AAA | Títulos, titulares, texto principal |
| `--text-secondary` (`#e4ebe6`) / `#101411` | `15.33:1` | AAA | Descripciones y subtítulos |
| `--text-muted` (`#b6bfb8`) / `#232925` | `7.87:1` | AAA | Metadatos secundarios |
| `--text-subtle` (`#909692`) / `#232925` | `4.92:1` | AA | Etiquetas discretas y pies de nota |
| `--text-accent` (`#5fed83`) / `#101411` | `12.32:1` | AAA | Kickers, acentos y estados activos |
| `--text-on-emerald` (`#041509`) / `#0fbf3e` | `7.65:1` | AAA | Texto sobre CTAs primarios esmeralda |
| `#f2f5f3` / `--gh-green-5` (`#08872b`) | `4.24:1` | Solo texto grande | **No usar** texto claro pequeño sobre `#08872b` sólido; usar solo como parada de gradiente o brillo |

---

## 2. Contrato de tokens CSS (`apps/desktop/src/styles/tokens.css`)

Se sigue arquitectura de dos niveles: **primitivos** (`--gh-*`) y **semánticos** (`--surface-*`, `--border-*`, `--text-*`, `--color-*`, `--space-*`, `--radius-*`, `--dur-*`, `--ease-*`, `--shadow-*`, `--z-*`). Los componentes nuevos (`hero.css`, `cards.css`) deben consumir tokens semánticos y evitar hexadecimales sueltos. Se conservan los alias heredados (`--acrylic`, `--acrylic-strong`, `--border`, `--border-soft`, `--ease-console`) para compatibilidad con `styles.css`.

Cargar en `main.tsx` antes de `styles.css`:

1. `./styles/tokens.css`
2. `./styles/hero.css`
3. `./styles/cards.css`
4. `./styles.css`

### Espaciado (cuadrícula 4pt / 8pt — regla Gestalt ~40 %)

`--space-1` (`4px`) → `--space-2` (`8px`) → `--space-3` (`12px`) → `--space-4` (`16px`) → `--space-5` (`20px`) → `--space-6` (`24px`) → `--space-7` (`28px`) → `--space-8` (`32px`) → `--space-9` (`36px`) → `--space-10` (`40px`) → `--space-11` (`44px`) → `--space-12` (`48px`).

Cada contenedor padre respira aprox. `1.4×` respecto a sus hijos (`8px` → `12px` → `16px` → `24px` → `32px`), agrupando elementos relacionados por proximidad sin depender de divisores pesados.

### Radios y regla de anidamiento

`outer_radius = inner_radius + padding`

- `--radius-xs: 4px`, `--radius-sm: 8px`, `--radius-md: 12px`, `--radius-lg: 14px`, `--radius-crest: 14px`, `--radius-card: 18px`, `--radius-panel: 20px`, `--radius-modal: 22px`, `--radius-hero: 24px`, `--radius-pill: 999px`.
- Reservar `--radius-pill` para chips pequeños, botones y controles cápsula; no usar en tarjetas grandes ni modales.

---

## 3. Reglas de Hero, tarjetas y recorte de esquinas

### Hero editorial (`HeroSpotlight`)
- **Carril de metadatos editorial:** punto esmeralda de `6px` + etiqueta breve en tracking abierto (`--tracking-editorial`) + línea divisoria sutil + modo de juego (`PC · Gratuito` / `Web · Gratuito`) + géneros en *Title Case*. Sustituye las 4 píldoras multicolores.
- **Glass Score Crest:** insignia rectangular de cristal oscuro (`--surface-glass-crest`, `--radius-crest: 14px`, `--shadow-crest`), micro-etiqueta `ÍNDICE DE CALIDAD`, cifra tabular (`font-variant-numeric: tabular-nums`) y barra de progreso esmeralda de `2px`. Sustituye el círculo verde `PTS`.
- **Crossfade de doble capa:** `{ currentGame, previousGame }` con `--dur-hero-crossfade` (`900ms`) y asentamiento suave `scale(1.035 → 1.0)`; el texto entra con `--dur-copy-glide` (`620ms`) y `--ease-natural`. Limpiar siempre temporizadores en desmontaje o cambio.
- **Scrims ópticos:** usar `--surface-scrim-hero-side` y `--surface-scrim-hero-bottom` para garantizar contraste AA sobre arte claro u oscuro.

### Tarjetas (`QuickRibbonCard`, `CatalogGridCard`) — Arquitectura de 2 capas (`v0.2.4`)
1. **Separación de halo neón y recorte de esquinas:**
   - `.gc-card` (raíz `<button>`): sin `all: unset`, `overflow: visible; isolation: isolate;` para que la difusión exterior respire alrededor de la tarjeta.
   - `.gc-neon-aura` (`z-index: 0`, detrás de la superficie): difusión multicapa (`blur(18px)` + `::after` `blur(28px)`) con `conic-gradient` girando lentamente (`gcNeonOrbit 9.5s linear infinite`) usando **GitHub Primary Green + Wider Spectrum** (`#0fbf3e`, `#5fed83`, `#3094ff`, `#583af7`, `#8534f3`, `#f73678`, `#5fb9ff`). Entra y sale en **`1150ms`** (`--dur-neon-bloom`, `--ease-neon`).
   - `.gc-surface` (`z-index: 2`): concentra el recorte estricto en Chromium/WebView2:
     `border-radius: var(--radius-card); clip-path: inset(0 round var(--radius-card)); overflow: hidden; transform: translateZ(0);`
     y el borde verde esmeralda nítido en `.gc-surface::after` (`padding: 1.5px; mask-composite: exclude;`).
2. **Fondo estático y cero salto de layout (`CLS = 0`):** `.ambient-layer` es fijo (sin `backgroundImage` dinámico ni ondas animadas). El Hero tiene altura fija en escritorio (`556px`) y `crossfade` solo por `opacity`. Solo las tarjetas del ribbon superior previsualizan en el Hero; las tarjetas del catálogo inferior no mueven el Hero ni la ventana.
3. **Prohibido `backdrop-filter` sin máscara en el pie de tarjeta:** elimina la costura horizontal de desenfoque. Usar el gradiente óptico de 5 paradas (`--surface-scrim-card`), manteniendo vibrante el 55–65 % superior del arte.
4. **Respaldo ante imagen rota:** mostrar fondo de marca oscuro intencional cuando falte o falle la portada.
5. **Cajón de CTA suave:** animar con `grid-template-rows: 0fr → 1fr` y `--dur-cta-glide` (`680ms`), nunca con `max-height` brusco.

---

## 4. Coreografía de movimiento y accesibilidad

| Token | Valor | Propósito |
| --- | --- | --- |
| `--ease-natural` | `cubic-bezier(0.16, 1, 0.3, 1)` | Curva principal de desaceleración tipo consola AAA |
| `--dur-press` / `--dur-micro` / `--dur-ui` | `120ms` / `180ms` / `260ms` | Feedback táctil inmediato (clic, foco, controles) |
| `--dur-copy-glide` | `620ms` | Entrada suave del bloque editorial del Hero |
| `--dur-cta-glide` | `680ms` | Despliegue fluido de CTA en tarjetas |
| `--dur-card-hover` | `720ms` | Elevación sutil de tarjeta (`translateY(-4px) scale(1.022)`) |
| `--dur-hero-crossfade` | `900ms` | Transición cruzada del fondo Hero |
| `--dur-art-pan` | `1150ms` | Zoom cinematográfico sutil del arte (`scale(1.055)`) |

- **Hover intent:** `165ms` en el ribbon para evitar parpadeos al cruzar tarjetas rápido.
- **Reconciliación con guías web genéricas:** la referencia general `animation.md` recomienda `< 600ms` para formularios/utilidades web; aquí el feedback táctil respeta `120–260ms`, mientras que las transiciones de arte y foco (`620–1150ms`) responden intencionalmente a la estética sedosa de consola AAA (sin bucles infinitos bruscos en hover).
- **Solo propiedades GPU:** animar `transform` y `opacity`; evitar `width`, `height`, `top`, `left` y `transition: all`.
- **Foco visible:** `:focus-visible` obligatorio (`outline: 2px solid var(--focus-ring-color); outline-offset: 2px;`). Nunca eliminar el outline sin sustituto.
- **Movimiento reducido:** `@media (prefers-reduced-motion: reduce)` reduce todos los tokens `--dur-*` a `0.01ms` en `tokens.css`.
- **Iconos vectoriales:** usar `lucide-react` con trazo consistente y `aria-hidden="true"` en iconos decorativos junto a texto; sin emojis como controles de UI.

---

## 5. Copy orientado al jugador (Español)

- **Cero jerga técnica en Hero y tarjetas:** prohibido mostrar hashes `SHA-256`, identificadores SPDX de licencia, URLs de repositorios, ramas o nombres de assets.
- **Divulgación progresiva:** toda verificación técnica (`SHA-256`, origen, licencia, tamaño de descarga) vive únicamente dentro de `<details>` colapsables en la ficha del juego.
- **CTAs concretos y verbales:** `Instalar gratis`, `Jugar ahora`, `Abrir juego web`, `Ver ficha y tráiler`.
- **Estados completos:** diseñar estados *vacío*, *cargando*, *error con recuperación* y *deshabilitado* (`disabled` / `aria-disabled="true"`).
- **Tamaño mínimo legible:** evitar texto esencial menor a `11px` (`--text-micro`).

---

## 6. Skills globales instalados (fuera del repositorio)

Ubicación obligatoria: `C:\Users\Cristian\.gemini\config\skills\` (nunca dentro de `C:\dev\GitArcade`). Total: **5 skills / 29 archivos** descargados vía `gh api` sin `git clone`:

| Skill | Origen | Contenido instalado |
| --- | --- | --- |
| `ui-ux-pro-max` | `nextlevelbuilder/ui-ux-pro-max-skill` | `SKILL.md`, `references/{quick-reference,pro-rules}.md`, `data/{styles,colors,typography,ux-guidelines,motion}.csv`, `data/stacks/react.csv` |
| `frontend-design` | `anthropics/skills` | `SKILL.md`, `LICENSE.txt` |
| `audit-design-system` | `edenspiekermann/Skills` | `SKILL.md` |
| `rad-spacing` | `nolanperk/rad-spacing` | `SKILL.md` (frontmatter YAML válido) |
| `claude-design-auditor` | `Ashutos1997/claude-design-auditor-skill` | `SKILL.md`, 15 archivos en `references/*.md` |
