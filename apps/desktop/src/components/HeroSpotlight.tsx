import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogGame } from "@gitarcade/contracts";
import { Compass, Download, Film, Play } from "lucide-react";
import { isWebPlayable } from "../lib/catalog";

const HERO_CROSSFADE_CLEANUP_MS = 920;
const MAX_VISIBLE_GENRES = 3;

const TECHNICAL_TAG_PATTERN =
  /^(?:mit|gpl(?:-[0-9.]+)?|agpl(?:-[0-9.]+)?|lgpl(?:-[0-9.]+)?|apache(?:-[0-9.]+)?|bsd(?:-[0-9-]+)?|mpl(?:-[0-9.]+)?|cc0(?:-[0-9.]+)?|unlicense|spdx|sha-?256|oss|open-?source|github|gitlab|repo)$/i;

const INLINE_LICENSE_JARGON_PATTERN =
  /\s*\((?:MIT|GPL(?:-[0-9.]+)?|AGPL(?:-[0-9.]+)?|LGPL(?:-[0-9.]+)?|Apache(?:-[0-9.]+)?|BSD(?:-[0-9-]+)?|MPL(?:-[0-9.]+)?|CC0(?:-[0-9.]+)?|Unlicense)\)/gi;

const GENRE_LABELS: Readonly<Record<string, string>> = {
  "2d": "2D",
  "3d": "3D",
  "4x": "4X",
  accion: "Acción",
  action: "Acción",
  "action-arcade": "Acción Arcade",
  "action-rpg": "Action RPG",
  adventure: "Aventura",
  arcade: "Arcade",
  arena: "Arena",
  "artes-marciales": "Artes Marciales",
  automation: "Automatización",
  aventura: "Aventura",
  "beat-em-up": "Beat 'em Up",
  beatemup: "Beat 'em Up",
  brawler: "Brawler",
  ajedrez: "Ajedrez",
  "board-game": "Tablero",
  building: "Construcción",
  "bullet-hell": "Bullet Hell",
  campana: "Campaña",
  carreras: "Carreras",
  chess: "Ajedrez",
  chile: "Chile",
  "city-builder": "Construcción Urbana",
  ciudades: "Ciudades",
  clasico: "Clásico",
  classic: "Clásico",
  "co-op": "Cooperativo",
  combat: "Combate",
  comercio: "Comercio",
  conduccion: "Conducción",
  construccion: "Construcción",
  cooperativo: "Cooperativo",
  crpg: "cRPG",
  "dark-fantasy": "Fantasía Oscura",
  drift: "Drift",
  driving: "Conducción",
  "dungeon-crawler": "Dungeon Crawler",
  ecologia: "Ecología",
  economia: "Economía",
  "editor-niveles": "Editor de Niveles",
  espacio: "Espacio",
  estrategia: "Estrategia",
  evolucion: "Evolución",
  factory: "Automatización",
  fantasy: "Fantasía",
  fighter: "Peleas",
  fighting: "Peleas",
  fisica: "Física",
  flight: "Vuelo",
  fps: "FPS",
  gestion: "Gestión",
  habilidad: "Habilidad",
  "hack-and-slash": "Hack & Slash",
  indie: "Indie",
  isometric: "Isométrico",
  jrpg: "JRPG",
  "jump-and-run": "Plataformas",
  kart: "Kart",
  logic: "Lógica",
  logica: "Lógica",
  lucha: "Lucha",
  management: "Gestión",
  "martial-arts": "Artes Marciales",
  mech: "Mechas",
  mechas: "Mechas",
  metroidvania: "Metroidvania",
  moddable: "Con Mods",
  "monster-tamer": "Domador de Criaturas",
  motorsport: "Automovilismo",
  mugen: "M.U.G.E.N",
  multiplayer: "Multijugador",
  multijugador: "Multijugador",
  "multijugador-local": "Multijugador Local",
  "mundo-abierto": "Mundo Abierto",
  music: "Música",
  musica: "Música",
  "open-world": "Mundo Abierto",
  pelea: "Peleas",
  peleas: "Peleas",
  physics: "Física",
  "pixel-art": "Pixel Art",
  plataforma: "Plataformas",
  plataformas: "Plataformas",
  platform: "Plataformas",
  platformer: "Plataformas",
  precision: "Precisión",
  puzle: "Puzle",
  puzles: "Puzles",
  puzzle: "Puzle",
  race: "Carreras",
  racing: "Carreras",
  rally: "Rally",
  "real-time-strategy": "RTS",
  retro: "Retro",
  rhythm: "Ritmo",
  "rhythm-game": "Ritmo",
  ritmo: "Ritmo",
  roguelike: "Roguelike",
  roguelite: "Roguelite",
  rollback: "Rollback",
  rompecabezas: "Rompecabezas",
  rpg: "RPG",
  rts: "RTS",
  sandbox: "Sandbox",
  "sci-fi": "Sci-Fi",
  shmup: "Shoot 'em Up",
  shooter: "Shooter",
  "side-scroller": "Acción Lateral",
  sim: "Simulación",
  simulacion: "Simulación",
  simulation: "Simulación",
  space: "Espacio",
  stepmania: "StepMania",
  strategy: "Estrategia",
  survival: "Supervivencia",
  tablero: "Tablero",
  tactica: "Táctica",
  tactics: "Táctica",
  "tactical-rpg": "Tactical RPG",
  "top-down": "Vista Cenital",
  "tower-defense": "Tower Defense",
  tps: "TPS",
  "turn-based": "Por Turnos",
  "turn-based-strategy": "Estrategia por Turnos",
  "twin-stick": "Twin-Stick",
  tycoon: "Tycoon",
  vehiculos: "Vehículos",
  velocidad: "Velocidad",
  versus: "Versus",
  "vida-artificial": "Vida Artificial",
  voxel: "Vóxel",
  vuelo: "Vuelo",
  wrestling: "Lucha Libre",
};

const UPPERCASE_ACRONYMS = new Set([
  "2d",
  "3d",
  "4x",
  "ai",
  "arpg",
  "fps",
  "hd",
  "jrpg",
  "mmo",
  "pve",
  "pvp",
  "rpg",
  "rts",
  "tps",
  "vr",
]);

function formatGenreTag(rawTag: string): string | null {
  const cleaned = rawTag.trim();
  if (!cleaned || TECHNICAL_TAG_PATTERN.test(cleaned)) {
    return null;
  }

  const normalizedKey = cleaned
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const mapped = GENRE_LABELS[normalizedKey];
  if (mapped) {
    return mapped.trim();
  }

  return cleaned
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (UPPERCASE_ACRONYMS.has(lower)) {
        return lower.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function getEditorialGenres(tags: readonly string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const tag of tags) {
    const label = formatGenreTag(tag);
    if (!label) continue;
    const dedupKey = label.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    result.push(label);
    if (result.length >= MAX_VISIBLE_GENRES) break;
  }

  return result;
}

function getEditorialKicker(game: CatalogGame): string {
  if (game.quality.tier === "featured") {
    return "DESTACADO";
  }
  if (game.trust.originFeed === "community") {
    return "LISTA COMUNITARIA";
  }
  return "SELECCIÓN CURADA";
}

function sanitizePlayerSummary(summary: string): string {
  return summary.replace(INLINE_LICENSE_JARGON_PATTERN, "").replace(/\s{2,}/g, " ").trim();
}

function formatQualityScore(score: number): { formatted: string; ratio: number } {
  const safeScore = Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0;
  const rounded = Math.round(safeScore * 10) / 10;
  const formatted = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return {
    formatted,
    ratio: Number((safeScore / 100).toFixed(4)),
  };
}

function resolveHeroArtworkUrl(
  game: CatalogGame,
  failedUrls: Readonly<Record<string, true>>,
): string {
  const candidates = [
    game.cover?.url,
    ...(game.screenshots?.map((shot) => shot.url) ?? []),
  ];
  for (const url of candidates) {
    if (typeof url === "string" && url.trim().length > 0 && !failedUrls[url]) {
      return url;
    }
  }
  return "";
}

function getMonogram(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return "GA";
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0].charAt(0)}${words[1].charAt(0)}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export interface HeroSpotlightProps {
  /** Currently focused or featured catalog game displayed on the Hero stage. */
  game: CatalogGame;
  /** Whether this game is currently installed locally on the user's PC. */
  isInstalled: boolean;
  /** Triggered when clicking primary CTA ("Instalar gratis") for an uninstalled PC game. */
  onInstall: (game: CatalogGame) => void;
  /** Triggered when clicking primary CTA ("Jugar ahora") for an installed PC game. */
  onLaunch: (game: CatalogGame) => void;
  /** Triggered when clicking primary CTA ("Abrir juego web") for a web-playable game. */
  onOpenWeb: (game: CatalogGame) => void;
  /** Triggered when clicking secondary CTA ("Ver ficha y tráiler"). */
  onOpenDetails: (game: CatalogGame) => void;
  /** Optional busy/disabled flag while an action is already starting. */
  isBusy?: boolean;
  /** Bottom stage slot for the Quick Ribbon cards strip. */
  children?: React.ReactNode;
}

interface BackdropTransitionState {
  currentGame: CatalogGame;
  previousGame: CatalogGame | null;
  transitionSeq: number;
}

interface HeroBackdropLayerProps {
  game: CatalogGame;
  variant: "previous" | "current";
  isCrossfading: boolean;
  failedUrls: Readonly<Record<string, true>>;
  onImageError: (url: string) => void;
}

function HeroBackdropLayer({
  game,
  variant,
  isCrossfading,
  failedUrls,
  onImageError,
}: HeroBackdropLayerProps) {
  const artUrl = resolveHeroArtworkUrl(game, failedUrls);
  const layerClass = [
    "hero-spotlight__media",
    `hero-spotlight__media--${variant}`,
    variant === "current" && isCrossfading ? "is-crossfading" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={layerClass}>
      <div className="hero-spotlight__fallback">
        <span className="hero-spotlight__fallback-monogram">{getMonogram(game.title)}</span>
      </div>
      {artUrl ? (
        <img
          className="hero-spotlight__img"
          src={artUrl}
          alt=""
          decoding="async"
          draggable={false}
          onError={() => onImageError(artUrl)}
        />
      ) : null}
    </div>
  );
}

export function HeroSpotlight({
  game,
  isInstalled,
  onInstall,
  onLaunch,
  onOpenWeb,
  onOpenDetails,
  isBusy = false,
  children,
}: HeroSpotlightProps) {
  const [backdrop, setBackdrop] = useState<BackdropTransitionState>(() => ({
    currentGame: game,
    previousGame: null,
    transitionSeq: 0,
  }));
  const [failedUrls, setFailedUrls] = useState<Record<string, true>>({});
  const cleanupTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setBackdrop((prev) => {
      if (prev.currentGame.id === game.id) {
        return prev.currentGame === game ? prev : { ...prev, currentGame: game };
      }
      return {
        currentGame: game,
        previousGame: prev.currentGame,
        transitionSeq: prev.transitionSeq + 1,
      };
    });
  }, [game]);

  useEffect(() => {
    if (!backdrop.previousGame) {
      return;
    }

    if (cleanupTimerRef.current !== null) {
      window.clearTimeout(cleanupTimerRef.current);
    }

    cleanupTimerRef.current = window.setTimeout(() => {
      cleanupTimerRef.current = null;
      setBackdrop((prev) => (prev.previousGame ? { ...prev, previousGame: null } : prev));
    }, HERO_CROSSFADE_CLEANUP_MS);

    return () => {
      if (cleanupTimerRef.current !== null) {
        window.clearTimeout(cleanupTimerRef.current);
        cleanupTimerRef.current = null;
      }
    };
  }, [backdrop.transitionSeq, backdrop.previousGame]);

  const handleImageError = (failedUrl: string) => {
    if (!failedUrl) return;
    setFailedUrls((prev) => (prev[failedUrl] ? prev : { ...prev, [failedUrl]: true }));
  };

  const webPlayable = isWebPlayable(game);
  const kicker = getEditorialKicker(game);
  const platformLabel = webPlayable ? "Juego directo · Gratuito" : "PC · Gratuito";
  const genres = useMemo(() => getEditorialGenres(game.tags), [game.tags]);
  const cleanSummary = useMemo(() => sanitizePlayerSummary(game.summary), [game.summary]);
  const { formatted: formattedScore, ratio: scoreRatio } = useMemo(
    () => formatQualityScore(game.quality.score),
    [game.quality.score],
  );

  const scoreFillStyle = useMemo(
    () => ({ "--score-ratio": scoreRatio }) as React.CSSProperties,
    [scoreRatio],
  );

  const handlePrimaryClick = () => {
    if (webPlayable) {
      onOpenWeb(game);
      return;
    }
    if (isInstalled) {
      onLaunch(game);
      return;
    }
    onInstall(game);
  };

  const rootClassName = children
    ? "hero-spotlight"
    : "hero-spotlight hero-spotlight--compact";

  return (
    <section className={rootClassName} aria-label={`Juego destacado: ${game.title}`}>
      <div className="hero-spotlight__backdrop" aria-hidden="true">
        {backdrop.previousGame ? (
          <HeroBackdropLayer
            key={`prev-${backdrop.previousGame.id}-${backdrop.transitionSeq}`}
            game={backdrop.previousGame}
            variant="previous"
            isCrossfading={false}
            failedUrls={failedUrls}
            onImageError={handleImageError}
          />
        ) : null}

        <HeroBackdropLayer
          key={`curr-${backdrop.currentGame.id}`}
          game={backdrop.currentGame}
          variant="current"
          isCrossfading={backdrop.transitionSeq > 0}
          failedUrls={failedUrls}
          onImageError={handleImageError}
        />

        <div className="hero-spotlight__scrim" />
        <div className="hero-spotlight__vignette-rim" />
      </div>

      <div className="hero-spotlight__body">
        <div key={game.id} className="hero-spotlight__copy">
          <div className="hero-rail">
            <span className="hero-rail__kicker-group">
              <span className="hero-rail__beacon" aria-hidden="true" />
              <span className="hero-rail__kicker">{kicker}</span>
            </span>

            <span className="hero-rail__divider" aria-hidden="true" />
            <span className="hero-rail__platform">{platformLabel}</span>

            {genres.length > 0 ? (
              <>
                <span className="hero-rail__divider" aria-hidden="true" />
                <ul className="hero-rail__genres" aria-label="Géneros">
                  {genres.map((genre, idx) => (
                    <li key={genre} className="hero-rail__genre-item">
                      {idx > 0 ? (
                        <span className="hero-rail__dot" aria-hidden="true">
                          ·
                        </span>
                      ) : null}
                      <span className="hero-rail__genre">{genre}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>

          <h1 className="hero-spotlight__title">{game.title}</h1>
          <p className="hero-spotlight__summary">{cleanSummary}</p>

          <div className="hero-spotlight__toolbar">
            <div className="hero-spotlight__actions">
              <button
                type="button"
                className={
                  webPlayable
                    ? "hero-cta hero-cta--primary hero-cta--web"
                    : "hero-cta hero-cta--primary"
                }
                disabled={isBusy}
                onClick={handlePrimaryClick}
              >
                {webPlayable ? (
                  <>
                    <Play size={16} aria-hidden="true" />
                    <span>Jugar al instante</span>
                  </>
                ) : isInstalled ? (
                  <>
                    <Play size={16} aria-hidden="true" />
                    <span>Jugar ahora</span>
                  </>
                ) : (
                  <>
                    <Download size={16} aria-hidden="true" />
                    <span>Instalar gratis</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="hero-cta hero-cta--secondary"
                onClick={() => onOpenDetails(game)}
              >
                {game.trailer ? (
                  <Film size={16} aria-hidden="true" />
                ) : (
                  <Compass size={16} aria-hidden="true" />
                )}
                <span>Ver ficha y tráiler</span>
              </button>
            </div>

            <div
              className="hero-score-crest"
              role="group"
              aria-label={`Índice de calidad: ${formattedScore} sobre 100`}
            >
              <div className="hero-score-crest__header">
                <span className="hero-score-crest__label">ÍNDICE DE CALIDAD</span>
                <span className="hero-score-crest__readout">
                  <strong className="hero-score-crest__value">{formattedScore}</strong>
                  <span className="hero-score-crest__scale">/100</span>
                </span>
              </div>
              <div className="hero-score-crest__track" aria-hidden="true">
                <div className="hero-score-crest__fill" style={scoreFillStyle} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {children ? <div className="hero-spotlight__ribbon-slot">{children}</div> : null}
    </section>
  );
}

export default HeroSpotlight;
