import React, { useEffect, useMemo, useState } from "react";
import type { CatalogGame } from "@gitarcade/contracts";
import { Check, Download, Film, Gamepad2, Globe, Image as ImageIcon, Play, Star } from "lucide-react";
import { isWebPlayable } from "../lib/catalog";

export interface BaseGameCardProps {
  game: CatalogGame;
  isActive?: boolean;
  isInstalled?: boolean;
  statusLabel?: string;
  index?: number;
  className?: string;
  tabIndex?: number;
  onHoverEnter?: (game: CatalogGame) => void;
  onHoverLeave?: () => void;
  onFocusImmediate?: (game: CatalogGame) => void;
  onOpen: (game: CatalogGame) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
}

export interface QuickRibbonCardProps extends BaseGameCardProps {
  isLead?: boolean;
}

export interface CatalogGridCardProps extends BaseGameCardProps {}

const TAG_LABELS: Record<string, string> = {
  accion: "Acción",
  action: "Acción",
  "action-arcade": "Acción arcade",
  "action-rpg": "RPG de acción",
  adventure: "Aventura",
  ajedrez: "Ajedrez",
  arcade: "Arcade",
  arena: "Arena",
  arpg: "RPG de acción",
  aventura: "Aventura",
  automation: "Automatización",
  "beat-em-up": "Peleas",
  "board-game": "Tablero",
  brawler: "Peleas",
  building: "Construcción",
  "bullet-hell": "Bullet hell",
  campana: "Campaña",
  carreras: "Carreras",
  chess: "Ajedrez",
  "city-builder": "Construcción",
  classic: "Clásico",
  drift: "Drift",
  driving: "Conducción",
  "dungeon-crawler": "Mazmorras",
  estrategia: "Estrategia",
  factory: "Fábricas",
  fighter: "Peleas",
  fighting: "Peleas",
  flight: "Vuelo",
  fps: "FPS",
  habilidad: "Habilidad",
  "hack-and-slash": "Hack & Slash",
  indie: "Indie",
  jrpg: "JRPG",
  "jump-and-run": "Plataforma",
  kart: "Karting",
  logic: "Lógica",
  logica: "Lógica",
  lucha: "Peleas",
  management: "Gestión",
  mech: "Mechas",
  metroidvania: "Metroidvania",
  "monster-tamer": "Criaturas",
  motorsport: "Automovilismo",
  music: "Música",
  musica: "Música",
  pelea: "Peleas",
  peleas: "Peleas",
  physics: "Física",
  platform: "Plataforma",
  plataforma: "Plataforma",
  plataformas: "Plataforma",
  platformer: "Plataforma",
  puzle: "Puzles",
  puzles: "Puzles",
  puzzle: "Puzles",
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
  rompecabezas: "Puzles",
  rpg: "RPG",
  rts: "RTS",
  sandbox: "Sandbox",
  shooter: "Disparos",
  shmup: "Disparos",
  "side-scroller": "Plataforma",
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
  "tactical-rpg": "RPG táctico",
  "tower-defense": "Tower Defense",
  tps: "TPS",
  "turn-based": "Por turnos",
  "turn-based-strategy": "Estrategia por turnos",
  "twin-stick": "Disparos",
  tycoon: "Gestión",
  versus: "Versus",
  "4x": "4X",
};

function normalizeKey(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function formatTagTitleCase(tag: string): string {
  const key = normalizeKey(tag);
  if (!key) return "Juego";
  if (TAG_LABELS[key]) return TAG_LABELS[key];
  return tag
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function formatScore(score: number): string {
  if (!Number.isFinite(score)) return "—";
  return Number.isInteger(score) ? score.toFixed(0) : score.toFixed(1);
}

function getMonogram(title: string): string {
  const words = title
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }
  return title.trim().slice(0, 2).toUpperCase() || "GA";
}

function isSafeImageUrl(url: string | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.startsWith("https://") || trimmed.startsWith("/");
}

function useCoverCandidate(game: CatalogGame) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const seen = new Set<string>();
    const push = (url?: string) => {
      if (!isSafeImageUrl(url)) return;
      const trimmed = url.trim();
      if (seen.has(trimmed)) return;
      seen.add(trimmed);
      list.push(trimmed);
    };
    push(game.cover?.url);
    if (Array.isArray(game.screenshots)) {
      for (const shot of game.screenshots) {
        push(shot?.url);
      }
    }
    return list;
  }, [game.cover?.url, game.screenshots]);

  const candidatesKey = candidates.join("|");
  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
  }, [candidatesKey]);

  const activeUrl = candidateIdx < candidates.length ? candidates[candidateIdx] : null;
  const handleError = () => setCandidateIdx((prev) => prev + 1);

  return { activeUrl, handleError };
}

function getActionMeta(game: CatalogGame, isInstalled: boolean): { label: string; kind: "web" | "play" | "download" } {
  if (isWebPlayable(game)) {
    return { label: "Jugar al instante", kind: "web" };
  }
  if (isInstalled) {
    return { label: "Jugar ahora", kind: "play" };
  }
  return { label: "Ver y descargar", kind: "download" };
}

function renderActionIcon(kind: "web" | "play" | "download") {
  if (kind === "web") return <Globe size={12} aria-hidden="true" />;
  if (kind === "play") return <Play size={12} aria-hidden="true" />;
  return <Download size={12} aria-hidden="true" />;
}

interface TopTagResult {
  label: string;
  tone: "neutral" | "accent" | "featured";
  icon?: "globe" | "check" | "star";
}

function resolveTopTag(
  game: CatalogGame,
  opts: { isInstalled: boolean; isLead?: boolean; statusLabel?: string; primaryGenre: string },
): TopTagResult {
  if (opts.statusLabel) {
    return { label: opts.statusLabel, tone: "accent" };
  }
  if (isWebPlayable(game)) {
    return { label: "Instantáneo", tone: "accent", icon: "globe" };
  }
  if (opts.isInstalled) {
    return { label: "Instalado", tone: "accent", icon: "check" };
  }
  if (opts.isLead) {
    return { label: "Destacado", tone: "featured", icon: "star" };
  }
  return { label: opts.primaryGenre, tone: "neutral" };
}

function renderTopTagIcon(icon: TopTagResult["icon"]) {
  if (icon === "globe") return <Globe size={11} aria-hidden="true" />;
  if (icon === "check") return <Check size={11} aria-hidden="true" />;
  if (icon === "star") return <Star size={11} aria-hidden="true" />;
  return null;
}

function CoverMedia({
  game,
  eager,
  className,
}: {
  game: CatalogGame;
  eager: boolean;
  className: string;
}) {
  const { activeUrl, handleError } = useCoverCandidate(game);

  if (!activeUrl) {
    return (
      <div className="gc-fallback" aria-hidden="true">
        <div className="gc-fallback-grid" />
        <div className="gc-fallback-mark">
          <Gamepad2 size={18} aria-hidden="true" />
          <span className="gc-fallback-monogram">{getMonogram(game.title)}</span>
        </div>
      </div>
    );
  }

  return (
    <img
      src={activeUrl}
      alt=""
      aria-hidden="true"
      className={className}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={handleError}
    />
  );
}

export function QuickRibbonCard({
  game,
  isActive = false,
  isLead = false,
  isInstalled = false,
  statusLabel,
  index = 0,
  className,
  tabIndex,
  onHoverEnter,
  onHoverLeave,
  onFocusImmediate,
  onOpen,
  onKeyDown,
}: QuickRibbonCardProps) {
  const primaryGenre = formatTagTitleCase(game.tags[0] ?? "");
  const secondaryGenre = game.tags[1] ? formatTagTitleCase(game.tags[1]) : "";
  const scoreText = formatScore(game.quality.score);
  const tierClass = game.quality.tier === "featured" ? "is-featured" : game.quality.tier === "verified" ? "is-verified" : "";
  const action = getActionMeta(game, isInstalled);
  const topTag = resolveTopTag(game, { isInstalled, isLead, statusLabel, primaryGenre });
  const showsStatusTopTag = Boolean(statusLabel || isWebPlayable(game) || isInstalled || isLead);
  const bottomKicker = showsStatusTopTag ? primaryGenre : secondaryGenre;
  const classes = [
    "gc-card",
    "gc-ribbon-card",
    isLead ? "is-lead" : "",
    isActive ? "is-active" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const delayMs = Math.min(Math.max(index, 0), 8) * 45;

  return (
    <button
      type="button"
      className={classes}
      tabIndex={tabIndex}
      data-active={isActive ? "true" : undefined}
      aria-label={`${game.title}, ${primaryGenre}, valoración ${scoreText}. ${action.label}`}
      style={{ animationDelay: `${delayMs}ms` }}
      onMouseEnter={() => onHoverEnter?.(game)}
      onMouseLeave={() => onHoverLeave?.()}
      onFocus={() => onFocusImmediate?.(game)}
      onClick={() => onOpen(game)}
      onKeyDown={onKeyDown}
    >
      <span className="gc-neon-aura" aria-hidden="true" />
      <span className="gc-surface">
        <div className="gc-media">
          <CoverMedia game={game} eager={isLead || index < 4} className="gc-art-img gc-art-img-ribbon" />
        </div>

        <div className="gc-scrim" aria-hidden="true" />

        <div className="gc-top-bar">
          <span className={`gc-micro-tag is-${topTag.tone}`}>
            {renderTopTagIcon(topTag.icon)}
            <span>{topTag.label}</span>
          </span>
          <span className={`gc-score-capsule ${tierClass}`} aria-hidden="true">
            <span className="gc-score-dot" />
            <span className="gc-score-value">{scoreText}</span>
          </span>
        </div>

        <div className="gc-body gc-ribbon-body">
          {bottomKicker && <span className="gc-kicker">{bottomKicker}</span>}
          <strong className="gc-title gc-ribbon-title">{game.title}</strong>
          <div className="gc-cta-drawer" aria-hidden="true">
            <div className="gc-cta-drawer-inner">
              <span className="gc-cta-pill">
                {renderActionIcon(action.kind)}
                <span>{action.label}</span>
              </span>
            </div>
          </div>
        </div>
      </span>
    </button>
  );
}

export function CatalogGridCard({
  game,
  isActive = false,
  isInstalled = false,
  statusLabel,
  index = 0,
  className,
  tabIndex,
  onHoverEnter,
  onHoverLeave,
  onFocusImmediate,
  onOpen,
  onKeyDown,
}: CatalogGridCardProps) {
  const primaryGenre = formatTagTitleCase(game.tags[0] ?? "");
  const secondaryGenres = game.tags.slice(0, 2).map(formatTagTitleCase).join(" · ");
  const scoreText = formatScore(game.quality.score);
  const tierClass = game.quality.tier === "featured" ? "is-featured" : game.quality.tier === "verified" ? "is-verified" : "";
  const action = getActionMeta(game, isInstalled);
  const topTag = resolveTopTag(game, { isInstalled, statusLabel, primaryGenre });
  const shotCount = game.screenshots?.length ?? 0;
  const hasTrailer = Boolean(game.trailer);

  const classes = ["gc-card", "gc-grid-card", isActive ? "is-active" : "", className ?? ""].filter(Boolean).join(" ");
  const delayMs = Math.min(Math.max(index, 0), 12) * 35;

  return (
    <button
      type="button"
      className={classes}
      tabIndex={tabIndex}
      data-active={isActive ? "true" : undefined}
      aria-label={`${game.title}, ${secondaryGenres || primaryGenre}, valoración ${scoreText}. ${action.label}`}
      style={{ animationDelay: `${delayMs}ms` }}
      onMouseEnter={() => onHoverEnter?.(game)}
      onMouseLeave={() => onHoverLeave?.()}
      onFocus={() => onFocusImmediate?.(game)}
      onClick={() => onOpen(game)}
      onKeyDown={onKeyDown}
    >
      <span className="gc-neon-aura" aria-hidden="true" />
      <span className="gc-surface">
        <div className="gc-media">
          <CoverMedia game={game} eager={index < 4} className="gc-art-img gc-art-img-grid" />
        </div>

        <div className="gc-scrim" aria-hidden="true" />

        <div className="gc-top-bar">
          <span className={`gc-micro-tag is-${topTag.tone}`}>
            {renderTopTagIcon(topTag.icon)}
            <span>{topTag.label}</span>
          </span>
          <span className={`gc-score-capsule ${tierClass}`} aria-hidden="true">
            <span className="gc-score-dot" />
            <span className="gc-score-value">{scoreText}</span>
          </span>
        </div>

        <div className="gc-body gc-grid-body">
          <div className="gc-grid-row">
            <div className="gc-grid-meta">
              <strong className="gc-title gc-grid-title">{game.title}</strong>
              <span className="gc-grid-genres">{secondaryGenres || primaryGenre}</span>
            </div>
            {(hasTrailer || shotCount > 0) && (
              <div className="gc-media-flags" aria-hidden="true">
                {hasTrailer && (
                  <span className="gc-media-chip">
                    <Film size={11} aria-hidden="true" />
                  </span>
                )}
                {shotCount > 0 && (
                  <span className="gc-media-chip">
                    <ImageIcon size={11} aria-hidden="true" />
                    <span>{shotCount}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="gc-cta-drawer" aria-hidden="true">
            <div className="gc-cta-drawer-inner">
              <span className="gc-cta-pill">
                {renderActionIcon(action.kind)}
                <span>{action.label}</span>
              </span>
            </div>
          </div>
        </div>
      </span>
    </button>
  );
}
