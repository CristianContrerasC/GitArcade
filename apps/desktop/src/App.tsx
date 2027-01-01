import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogGame } from "@gitarcade/contracts";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Compass,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Library,
  Play,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import {
  DEFAULT_FEEDS,
  GENRE_FILTERS,
  countGamesByGenre,
  filterAndSortGames,
  formatBytes,
  gradientForSlug,
  isWebPlayable,
  normalizeFeedGames,
  type FeedSubscription,
  type GenreId,
} from "./lib/catalog";
import {
  cancelDownload,
  checkAppUpdate,
  deleteGithubToken,
  downloadAndInstall,
  fetchRemoteFeed,
  getClientSettings,
  installAppUpdate,
  isTauriRuntime,
  launchGame,
  listInstalled,
  onAppUpdateProgress,
  onDownloadProgress,
  openExternal,
  saveGithubToken,
  setInstallDir,
  uninstallGame,
  verifyIntegrity,
  type AppUpdateInfo,
  type AppUpdateProgress,
  type ClientSettings,
  type DownloadProgress,
  type InstalledGame,
} from "./lib/tauriBridge";

type Tab = "discover" | "library" | "downloads" | "settings";

const STORAGE_FEEDS_KEY = "gitarcade.feeds.v1";
const STORAGE_CACHE_KEY = "gitarcade.cachedGames.v1";

function loadSavedFeeds(): FeedSubscription[] {
  try {
    const raw = localStorage.getItem(STORAGE_FEEDS_KEY);
    if (!raw) return DEFAULT_FEEDS;
    const parsed = JSON.parse(raw) as FeedSubscription[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_FEEDS;
  } catch {
    return DEFAULT_FEEDS;
  }
}

function loadCachedGames(): CatalogGame[] {
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CatalogGame[]) : [];
  } catch {
    return [];
  }
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function App() {
  const [tab, setTab] = useState<Tab>("discover");
  const [feeds, setFeeds] = useState<FeedSubscription[]>(loadSavedFeeds);
  const [games, setGames] = useState<CatalogGame[]>(loadCachedGames);
  const [installed, setInstalled] = useState<InstalledGame[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, DownloadProgress>>({});
  const [settings, setSettings] = useState<ClientSettings>({ installDir: "", hasGithubToken: false });

  const [loading, setLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ kind: "info" | "warn" | "error"; text: string } | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState<AppUpdateProgress | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [clock, setClock] = useState(() => formatClock(new Date()));

  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "itch_github" | "github_oss" | "web_playable" | "community">("all");
  const [genreFilter, setGenreFilter] = useState<GenreId>("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"score" | "stars" | "downloads" | "title">("score");

  const [focusedSlug, setFocusedSlug] = useState<string | null>(null);
  const [selected, setSelected] = useState<CatalogGame | null>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [playingVideo, setPlayingVideo] = useState(false);
  const [confirmLaunch, setConfirmLaunch] = useState<{ game: InstalledGame; title: string } | null>(null);

  const [newFeedName, setNewFeedName] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [installDirInput, setInstallDirInput] = useState("");
  const [patInput, setPatInput] = useState("");

  const ribbonRef = useRef<HTMLDivElement | null>(null);
  const tauri = isTauriRuntime();

  async function refreshAll(activeFeeds = feeds) {
    setLoading(true);
    setStatusBanner(null);
    try {
      const [inst, cfg] = await Promise.all([listInstalled(), getClientSettings()]);
      setInstalled(inst);
      setSettings(cfg);
      setInstallDirInput(cfg.installDir);

      if (offlineMode) {
        setStatusBanner({ kind: "info", text: "Modo sin conexión activo: mostrando tus juegos guardados." });
        return;
      }

      const collected: CatalogGame[] = [];
      const failed: string[] = [];
      for (const feed of activeFeeds.filter((f) => f.enabled)) {
        try {
          const data = await fetchRemoteFeed(feed.url);
          collected.push(...normalizeFeedGames(data, feed.official));
        } catch {
          failed.push(feed.name);
        }
      }

      if (collected.length > 0) {
        const dedup = new Map<string, CatalogGame>();
        for (const g of collected) {
          if (!dedup.has(g.id) || g.trust.originFeed === "official") {
            dedup.set(g.id, g);
          }
        }
        const merged = [...dedup.values()];
        setGames(merged);
        localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(merged));
      }
      if (failed.length > 0) {
        setStatusBanner({
          kind: "warn",
          text: `No se pudo actualizar: ${failed.join(", ")}. Mostrando caché disponible.`,
        });
      }
    } catch (err) {
      setStatusBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Error cargando el catálogo.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckAppUpdate(silent = false) {
    if (!tauri || offlineMode) return;
    setCheckingUpdate(true);
    try {
      const info = await checkAppUpdate();
      setAppUpdate(info);
      if (!silent && info && !info.updateAvailable) {
        setStatusBanner({ kind: "info", text: `Ya tienes la última versión de GitArcade (v${info.currentVersion}).` });
      }
    } catch (err) {
      if (!silent) {
        setStatusBanner({
          kind: "warn",
          text: err instanceof Error ? err.message : "No se pudo comprobar si hay actualizaciones.",
        });
      }
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleInstallAppUpdate() {
    if (!appUpdate?.updateAvailable) return;
    try {
      await installAppUpdate(appUpdate);
    } catch (err) {
      setUpdateProgress(null);
      setStatusBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "No se pudo instalar la actualización.",
      });
    }
  }

  useEffect(() => {
    void refreshAll();
    void handleCheckAppUpdate(true);
    const clockTimer = window.setInterval(() => setClock(formatClock(new Date())), 30_000);
    let cleanupDl: (() => void) | undefined;
    let cleanupUpd: (() => void) | undefined;
    void onDownloadProgress((prog) => {
      setProgressMap((prev) => ({ ...prev, [prog.slug]: prog }));
      if (prog.stage === "done") {
        void listInstalled().then(setInstalled);
      }
    }).then((unlisten) => {
      cleanupDl = unlisten;
    });
    void onAppUpdateProgress((prog) => setUpdateProgress(prog)).then((unlisten) => {
      cleanupUpd = unlisten;
    });
    return () => {
      window.clearInterval(clockTimer);
      cleanupDl?.();
      cleanupUpd?.();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (confirmLaunch) setConfirmLaunch(null);
        else if (selected) setSelected(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected, confirmLaunch]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) for (const t of g.tags) set.add(t);
    return ["all", ...[...set].sort()];
  }, [games]);

  const genreCounts = useMemo(() => countGamesByGenre(games), [games]);

  const visibleGames = useMemo(
    () => filterAndSortGames(games, { query, sourceFilter, genre: genreFilter, tag: tagFilter, sort: sortBy }),
    [games, query, sourceFilter, genreFilter, tagFilter, sortBy],
  );

  const installedBySlug = useMemo(() => {
    const map = new Map<string, InstalledGame>();
    for (const item of installed) map.set(item.slug, item);
    return map;
  }, [installed]);

  const quickRibbonGames = useMemo(() => {
    const sorted = [...games].sort((a, b) => {
      const aInst = installedBySlug.has(a.slug) ? 1 : 0;
      const bInst = installedBySlug.has(b.slug) ? 1 : 0;
      if (aInst !== bInst) return bInst - aInst;
      return b.quality.score - a.quality.score;
    });
    return sorted.slice(0, 7);
  }, [games, installedBySlug]);

  const spotlightGame = useMemo(() => {
    if (focusedSlug) {
      const match = games.find((g) => g.slug === focusedSlug);
      if (match) return match;
    }
    return quickRibbonGames[0] ?? visibleGames[0] ?? games[0] ?? null;
  }, [focusedSlug, games, quickRibbonGames, visibleGames]);

  const spotlightInstalled = spotlightGame ? installedBySlug.get(spotlightGame.slug) : undefined;
  const activeDownloads = Object.values(progressMap);
  const ambientUrl = spotlightGame?.cover.url || spotlightGame?.screenshots?.[0]?.url || "";

  function openGameBlade(game: CatalogGame) {
    setFocusedSlug(game.slug);
    setSelected(game);
    setActiveMediaIdx(0);
    setPlayingVideo(false);
  }

  function handleTileKeyNav(e: React.KeyboardEvent, list: CatalogGame[], index: number) {
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = Math.min(list.length - 1, index + 1);
    else if (e.key === "ArrowLeft") nextIdx = Math.max(0, index - 1);
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openGameBlade(list[index]);
      return;
    }
    if (nextIdx >= 0 && nextIdx !== index) {
      e.preventDefault();
      setFocusedSlug(list[nextIdx].slug);
      const container = e.currentTarget.parentElement;
      const nextEl = container?.children.item(nextIdx) as HTMLElement | null;
      nextEl?.focus();
    }
  }

  async function handleOpenExternal(url?: string) {
    if (!url) return;
    try {
      await openExternal(url);
    } catch (err) {
      setStatusBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "No se pudo abrir el enlace en el navegador.",
      });
    }
  }

  async function handleInstall(game: CatalogGame) {
    setStatusBanner(null);
    if (isWebPlayable(game) && game.playUrl) {
      await handleOpenExternal(game.playUrl);
      return;
    }
    try {
      setSelected(null);
      setTab("downloads");
      const rec = await downloadAndInstall(game);
      setInstalled((prev) => [...prev.filter((i) => i.slug !== rec.slug), rec]);
      setStatusBanner({ kind: "info", text: `${game.title} instalado y listo para jugar.` });
    } catch (err) {
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "No se pudo completar la instalación." });
    }
  }

  async function handleVerify(slug: string) {
    try {
      const res = await verifyIntegrity(slug);
      setStatusBanner({ kind: res.ok ? "info" : "error", text: res.message });
    } catch (err) {
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "Error al verificar los archivos." });
    }
  }

  async function handleConfirmedLaunch(game: InstalledGame) {
    try {
      await launchGame(game.slug, true);
      setConfirmLaunch(null);
      setInstalled((prev) => prev.map((i) => (i.slug === game.slug ? { ...i, confirmedByUser: true } : i)));
    } catch (err) {
      setConfirmLaunch(null);
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "No se pudo abrir el juego." });
    }
  }

  async function handleUninstall(slug: string) {
    try {
      await uninstallGame(slug);
      setInstalled((prev) => prev.filter((i) => i.slug !== slug));
      setStatusBanner({ kind: "info", text: "Juego eliminado de tu biblioteca." });
    } catch (err) {
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "No se pudo desinstalar el juego." });
    }
  }

  function handleAddFeed(e: React.FormEvent) {
    e.preventDefault();
    const url = newFeedUrl.trim();
    if (!url.startsWith("https://")) {
      setStatusBanner({ kind: "error", text: "Las listas externas deben usar HTTPS." });
      return;
    }
    const next: FeedSubscription[] = [
      ...feeds,
      {
        id: `community-${Date.now()}`,
        name: newFeedName.trim() || new URL(url).hostname,
        url,
        official: false,
        enabled: true,
      },
    ];
    setFeeds(next);
    localStorage.setItem(STORAGE_FEEDS_KEY, JSON.stringify(next));
    setNewFeedName("");
    setNewFeedUrl("");
    void refreshAll(next);
  }

  function handleRemoveFeed(id: string) {
    const next = feeds.filter((f) => f.id !== id || f.official);
    setFeeds(next);
    localStorage.setItem(STORAGE_FEEDS_KEY, JSON.stringify(next));
    void refreshAll(next);
  }

  return (
    <div className="console-os">
      {/* Dynamic Xbox Series X-style ambient backdrop driven by the focused game */}
      <div className="ambient-layer" aria-hidden="true">
        <div
          key={ambientUrl || "default-bg"}
          className="ambient-art"
          style={
            ambientUrl
              ? { backgroundImage: `url("${ambientUrl}")` }
              : { background: "radial-gradient(circle at 70% 25%, #0a241b 0%, #101411 72%)" }
          }
        />
        <div className="ambient-wave ambient-wave-green" />
        <div className="ambient-wave ambient-wave-spectrum" />
        <div className="ambient-vignette" />
      </div>

      {/* Top floating console bar (Xbox Series X Dashboard HUD) */}
      <header className="console-topbar">
        <button className="guide-brand" onClick={() => setTab("discover")} title="Ir a Inicio">
          <span className="guide-orb">
            <Gamepad2 size={18} />
          </span>
          <span className="guide-wordmark">
            <strong>GitArcade</strong>
            <small>v0.2.2</small>
          </span>
        </button>

        <nav className="console-nav" aria-label="Navegación principal">
          <button className={tab === "discover" ? "active" : ""} onClick={() => setTab("discover")}>
            <Compass size={15} />
            <span>Inicio</span>
          </button>
          <button className={tab === "library" ? "active" : ""} onClick={() => setTab("library")}>
            <Library size={15} />
            <span>Biblioteca</span>
            {installed.length > 0 && <em className="nav-badge">{installed.length}</em>}
          </button>
          <button className={tab === "downloads" ? "active" : ""} onClick={() => setTab("downloads")}>
            <Download size={15} />
            <span>Descargas</span>
            {activeDownloads.length > 0 && <em className="nav-badge">{activeDownloads.length}</em>}
          </button>
          <button className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>
            <Settings size={15} />
            <span>Ajustes</span>
          </button>
        </nav>

        <div className="topbar-right">
          <div className="search-pill">
            <Search size={14} />
            <input
              type="text"
              placeholder="Buscar juegos..."
              value={query}
              onFocus={() => setTab("discover")}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button className="clear-search" onClick={() => setQuery("")} aria-label="Limpiar búsqueda">
                <X size={13} />
              </button>
            )}
          </div>

          <button
            className="icon-pill"
            onClick={() => void refreshAll()}
            disabled={loading}
            title="Actualizar lista de juegos"
            aria-label="Actualizar"
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} />
          </button>

          <button
            className={`icon-pill ${offlineMode ? "is-offline" : "is-online"}`}
            onClick={() => setOfflineMode((v) => !v)}
            title={offlineMode ? "Sin conexión (clic para reconectar)" : "En línea (clic para modo sin conexión)"}
          >
            {offlineMode ? <WifiOff size={15} /> : <span className="status-dot" />}
          </button>

          <div className="console-clock">{clock}</div>
        </div>
      </header>

      <main className="console-stage">
        {appUpdate?.updateAvailable && (
          <div className="update-toast">
            <div className="update-toast-info">
              <Sparkles size={18} />
              <div>
                <strong>¡Nueva versión disponible (v{appUpdate.latestVersion})!</strong>
                <p>
                  {updateProgress
                    ? updateProgress.stage === "launching"
                      ? "Abriendo instalador..."
                      : `Descargando: ${formatBytes(updateProgress.downloadedBytes)} / ${formatBytes(
                          updateProgress.totalBytes || appUpdate.sizeBytes,
                        )}`
                    : "Actualiza GitArcade en un clic sin salir de la aplicación."}
                </p>
              </div>
            </div>
            <button
              className="btn btn-hero"
              disabled={Boolean(updateProgress)}
              onClick={() => void handleInstallAppUpdate()}
            >
              <Download size={15} /> {updateProgress ? "Actualizando..." : "Actualizar ahora"}
            </button>
          </div>
        )}

        {statusBanner && (
          <div className={`toast toast-${statusBanner.kind}`}>
            <span>{statusBanner.text}</span>
            <button onClick={() => setStatusBanner(null)} aria-label="Cerrar aviso">
              <X size={14} />
            </button>
          </div>
        )}

        {tab === "discover" && (
          <div className="view-enter" key="view-discover">
            {/* Hero Spotlight Stage + Overlapping Quick Ribbon (Xbox Series X signature layout) */}
            {spotlightGame ? (
              <section className="hero-stage">
                <div
                  key={`hero-bg-${spotlightGame.id}`}
                  className="hero-stage-media"
                  style={
                    spotlightGame.cover.url
                      ? { backgroundImage: `url("${spotlightGame.cover.url}")` }
                      : { background: gradientForSlug(spotlightGame.slug) }
                  }
                />
                <div className="hero-stage-scrim" />

                <div key={`hero-copy-${spotlightGame.id}`} className="hero-stage-content">
                  <div className="hero-eyebrow">
                    {isWebPlayable(spotlightGame) ? (
                      <span className="eyebrow-pill eyebrow-web">
                        <Globe size={12} /> Web gratis
                      </span>
                    ) : (
                      <span className="eyebrow-pill eyebrow-green">
                        <ShieldCheck size={12} /> Gratis
                      </span>
                    )}
                    {spotlightGame.quality.tier === "featured" && (
                      <span className="eyebrow-pill eyebrow-gold">
                        <Star size={12} /> Destacado
                      </span>
                    )}
                    {spotlightGame.sourceMode === "itch_github" && (
                      <span className="eyebrow-pill eyebrow-purple">Indie</span>
                    )}
                    {spotlightGame.tags.slice(0, 2).map((t) => (
                      <span key={t} className="eyebrow-pill eyebrow-neutral">
                        {t}
                      </span>
                    ))}
                  </div>

                  <h1 className="hero-title">{spotlightGame.title}</h1>
                  <p className="hero-desc">{spotlightGame.summary}</p>

                  <div className="hero-actions">
                    {isWebPlayable(spotlightGame) ? (
                      <button
                        type="button"
                        className="btn btn-hero btn-web-play"
                        onClick={() => void handleOpenExternal(spotlightGame.playUrl)}
                      >
                        <Play size={16} /> Jugar ahora (Web)
                      </button>
                    ) : spotlightInstalled ? (
                      <button
                        className="btn btn-hero"
                        onClick={() => setConfirmLaunch({ game: spotlightInstalled, title: spotlightGame.title })}
                      >
                        <Play size={16} /> Jugar ahora
                      </button>
                    ) : (
                      <button className="btn btn-hero" onClick={() => void handleInstall(spotlightGame)}>
                        <Download size={16} /> Instalar gratis
                      </button>
                    )}
                    <button className="btn btn-glass" onClick={() => openGameBlade(spotlightGame)}>
                      {spotlightGame.trailer ? <Film size={15} /> : <Compass size={15} />} Ver ficha y tráiler
                    </button>
                    <div className="score-ring" title="Valoración general">
                      <strong>{spotlightGame.quality.score}</strong>
                      <span>pts</span>
                    </div>
                  </div>
                </div>

                {/* Overlapping Xbox Series X quick-jump tile strip */}
                <div className="quick-ribbon-wrap">
                  <div className="quick-ribbon-label">
                    {installed.length > 0 ? "Continuar y destacados" : "Destacados para ti"}
                  </div>
                  <div className="quick-ribbon" ref={ribbonRef}>
                    {quickRibbonGames.map((game, idx) => {
                      const isActive = spotlightGame.slug === game.slug;
                      const isInst = installedBySlug.has(game.slug);
                      return (
                        <button
                          key={game.id}
                          type="button"
                          className={`ribbon-tile ${idx === 0 ? "is-lead" : ""} ${isActive ? "is-focused" : ""}`}
                          onMouseEnter={() => setFocusedSlug(game.slug)}
                          onFocus={() => setFocusedSlug(game.slug)}
                          onClick={() => openGameBlade(game)}
                          onKeyDown={(e) => handleTileKeyNav(e, quickRibbonGames, idx)}
                          style={{ animationDelay: `${idx * 45}ms` }}
                        >
                          <div className="ribbon-inner">
                            <div
                              className="tile-art"
                              style={
                                game.cover.url
                                  ? { backgroundImage: `url("${game.cover.url}")` }
                                  : { background: gradientForSlug(game.slug) }
                              }
                            >
                              {!game.cover.url && (
                                <span className="cover-monogram">{game.title.slice(0, 2).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="tile-gloss" />
                            {idx === 0 && (
                              <span className="ribbon-flag">
                                <Star size={11} /> Top
                              </span>
                            )}
                            <span className="ribbon-score">{game.quality.score}</span>
                            <div className="ribbon-info">
                              <span className="ribbon-genre">{game.tags[0]}</span>
                              <strong className="ribbon-title">{game.title}</strong>
                              <span className="ribbon-cta">
                                {isWebPlayable(game) ? (
                                  <>
                                    <Globe size={12} /> Jugar en web
                                  </>
                                ) : isInst ? (
                                  <>
                                    <Play size={12} /> Jugar
                                  </>
                                ) : (
                                  <>
                                    <Download size={12} /> Ver y descargar
                                  </>
                                )}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            ) : (
              <section className="hero-empty">
                <div className="guide-orb orb-lg">
                  <Gamepad2 size={28} />
                </div>
                <h1>Descubre grandes juegos gratuitos para PC</h1>
                <p>
                  Una selección elegida por su calidad y buena recepción. Pulsa <strong>Actualizar</strong> para cargar
                  el catálogo de juegos.
                </p>
                <button className="btn btn-hero" onClick={() => void refreshAll()} disabled={loading}>
                  <RefreshCw size={15} className={loading ? "spin" : ""} /> Cargar catálogo
                </button>
              </section>
            )}

            {/* Full Catalog Shelf */}
            <section className="shelf">
              <div className="shelf-header">
                <div>
                  <h2>Explorar todo el catálogo</h2>
                  <span className="shelf-count">
                    {visibleGames.length} {visibleGames.length === 1 ? "juego gratuito" : "juegos gratuitos"}
                  </span>
                </div>

                <div className="shelf-controls">
                  <div className="chip-row">
                    {(
                      [
                        ["all", "Todos"],
                        ["itch_github", "Indies"],
                        ["github_oss", "Clásicos libres"],
                        ["web_playable", "Web gratis"],
                        ["community", "Listas externas"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        className={`chip ${sourceFilter === value ? "active" : ""}`}
                        onClick={() => setSourceFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="select-row">
                    <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                      {allTags.map((t) => (
                        <option key={t} value={t}>
                          {t === "all" ? "Todas las etiquetas" : t}
                        </option>
                      ))}
                    </select>
                    <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}>
                      <option value="score">Mejor valorados</option>
                      <option value="stars">Más populares</option>
                      <option value="downloads">Más jugados</option>
                      <option value="title">Nombre (A–Z)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Xbox Series X-styled Genre Filter Bar */}
              <div className="genre-bar" role="group" aria-label="Filtrar por género">
                {GENRE_FILTERS.map((genre) => {
                  const isActive = genreFilter === genre.id;
                  const count = genreCounts[genre.id];
                  return (
                    <button
                      key={genre.id}
                      type="button"
                      className={`genre-pill ${isActive ? "active" : ""}`}
                      aria-pressed={isActive}
                      onClick={() => setGenreFilter(genre.id)}
                    >
                      <span>{genre.label}</span>
                      {games.length > 0 && <em className="genre-count">{count}</em>}
                    </button>
                  );
                })}
              </div>

              {visibleGames.length === 0 ? (
                <div className="empty-tile">
                  <Sparkles size={26} />
                  <h3>Sin coincidencias</h3>
                  <p>Prueba con otra búsqueda o limpia los filtros para volver a ver todo el catálogo.</p>
                  <button
                    className="btn btn-glass"
                    onClick={() => {
                      setQuery("");
                      setGenreFilter("all");
                      setSourceFilter("all");
                      setTagFilter("all");
                    }}
                  >
                    Ver todos los juegos
                  </button>
                </div>
              ) : (
                <div className="tile-grid">
                  {visibleGames.map((game, idx) => {
                    const local = installedBySlug.get(game.slug);
                    const isFocused = focusedSlug === game.slug;
                    const webPlayable = isWebPlayable(game);
                    return (
                      <button
                        key={game.id}
                        type="button"
                        className={`game-tile ${isFocused ? "is-focused" : ""}`}
                        onMouseEnter={() => setFocusedSlug(game.slug)}
                        onFocus={() => setFocusedSlug(game.slug)}
                        onClick={() => openGameBlade(game)}
                        onKeyDown={(e) => handleTileKeyNav(e, visibleGames, idx)}
                        style={{ animationDelay: `${Math.min(idx, 12) * 35}ms` }}
                      >
                        <div
                          className="tile-art"
                          style={
                            game.cover.url
                              ? { backgroundImage: `url("${game.cover.url}")` }
                              : { background: gradientForSlug(game.slug) }
                          }
                        >
                          {!game.cover.url && (
                            <span className="cover-monogram">{game.title.slice(0, 2).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="tile-gloss" />
                        <div className="tile-top">
                          <span className={`score-chip tier-${game.quality.tier}`}>{game.quality.score}</span>
                          {webPlayable ? (
                            <span className="web-chip">
                              <Globe size={10} /> Web gratis
                            </span>
                          ) : local ? (
                            <span className="installed-chip">Instalado</span>
                          ) : null}
                        </div>
                        <div className="tile-bottom">
                          <div className="tile-meta-text">
                            <strong>{game.title}</strong>
                            <span>{game.tags.slice(0, 2).join(" · ")}</span>
                          </div>
                          <div className="tile-icons">
                            {game.trailer && (
                              <span title="Incluye video">
                                <Film size={12} />
                              </span>
                            )}
                            {game.screenshots && game.screenshots.length > 0 && (
                              <span title="Capturas">
                                <ImageIcon size={12} /> {game.screenshots.length}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "library" && (
          <section className="view-enter" key="view-library">
            <div className="shelf-header">
              <div>
                <h2>Tu Biblioteca</h2>
                <span className="shelf-count">
                  {installed.length} {installed.length === 1 ? "juego instalado" : "juegos instalados"}
                </span>
              </div>
            </div>
            {installed.length === 0 ? (
              <div className="empty-tile">
                <FolderOpen size={28} />
                <h3>Tu biblioteca está vacía</h3>
                <p>Vuelve a Inicio, elige un juego gratuito y pulsa Instalar para añadirlo aquí.</p>
                <button className="btn btn-hero" onClick={() => setTab("discover")}>
                  <Compass size={15} /> Explorar juegos
                </button>
              </div>
            ) : (
              <div className="library-stack">
                {installed.map((item, idx) => {
                  const catalogMatch = games.find((g) => g.slug === item.slug);
                  const latestVer = catalogMatch?.releases[0]?.version;
                  const hasUpdate = latestVer && latestVer !== item.version;
                  return (
                    <div
                      key={item.id}
                      className="library-row"
                      style={{ animationDelay: `${idx * 40}ms` }}
                    >
                      <div
                        className="library-thumb"
                        style={
                          catalogMatch?.cover.url
                            ? { backgroundImage: `url("${catalogMatch.cover.url}")` }
                            : { background: gradientForSlug(item.slug) }
                        }
                      />
                      <div className="library-info">
                        <strong>{item.title}</strong>
                        <p>
                          Versión {item.version}
                          {hasUpdate && <span className="update-tag">Actualización {latestVer}</span>}
                        </p>
                      </div>
                      <div className="row-actions">
                        <button
                          className="btn btn-hero"
                          onClick={() => setConfirmLaunch({ game: item, title: item.title })}
                        >
                          <Play size={14} /> Jugar
                        </button>
                        {hasUpdate && catalogMatch && (
                          <button className="btn btn-glass" onClick={() => void handleInstall(catalogMatch)}>
                            <Download size={14} /> Actualizar
                          </button>
                        )}
                        <button className="btn btn-glass" onClick={() => void handleVerify(item.slug)}>
                          <ShieldCheck size={14} /> Verificar
                        </button>
                        <button className="btn btn-danger" onClick={() => void handleUninstall(item.slug)} aria-label="Desinstalar">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === "downloads" && (
          <section className="view-enter" key="view-downloads">
            <div className="shelf-header">
              <div>
                <h2>Descargas</h2>
                <span className="shelf-count">Cola e historial reciente</span>
              </div>
            </div>
            {activeDownloads.length === 0 ? (
              <div className="empty-tile">
                <Download size={28} />
                <h3>No hay descargas en curso</h3>
                <p>Aquí verás el progreso en tiempo real cuando instales o actualices un juego.</p>
              </div>
            ) : (
              <div className="library-stack">
                {activeDownloads.map((d) => {
                  const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.downloadedBytes / d.totalBytes) * 100)) : 0;
                  return (
                    <div key={d.slug} className="library-row column">
                      <div className="row-spread">
                        <strong>{d.slug}</strong>
                        <span className="muted">
                          {d.stage} · {formatBytes(d.downloadedBytes)} / {formatBytes(d.totalBytes)} ({pct}%)
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      {d.message && <p className="muted">{d.message}</p>}
                      {d.stage === "downloading" && (
                        <div>
                          <button className="btn btn-danger" onClick={() => void cancelDownload(d.slug)}>
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === "settings" && (
          <section className="settings-stack view-enter" key="view-settings">
            <div className="shelf-header">
              <div>
                <h2>Ajustes</h2>
                <span className="shelf-count">Personaliza tu experiencia en GitArcade</span>
              </div>
            </div>

            <div className="glass-panel">
              <h3>
                <RefreshCw size={16} /> Actualizaciones de GitArcade
              </h3>
              <p className="muted">
                Versión instalada: <strong>v0.2.2</strong>.{" "}
                {appUpdate?.updateAvailable
                  ? `Hay una nueva versión disponible (v${appUpdate.latestVersion}).`
                  : "GitArcade busca actualizaciones automáticamente al abrirse."}
              </p>
              <div className="row-actions" style={{ marginTop: 12 }}>
                <button
                  className="btn btn-glass"
                  disabled={!tauri || checkingUpdate}
                  onClick={() => void handleCheckAppUpdate(false)}
                >
                  <RefreshCw size={14} className={checkingUpdate ? "spin" : ""} /> Buscar actualizaciones
                </button>
                {appUpdate?.updateAvailable && (
                  <button
                    className="btn btn-hero"
                    disabled={Boolean(updateProgress)}
                    onClick={() => void handleInstallAppUpdate()}
                  >
                    <Download size={14} /> Actualizar a v{appUpdate.latestVersion}
                  </button>
                )}
              </div>
            </div>

            <div className="glass-panel">
              <h3>
                <FolderOpen size={16} /> Carpeta donde se instalan tus juegos
              </h3>
              <p className="muted">Elige en qué carpeta de tu PC quieres guardar los juegos que descargues.</p>
              <div className="inline-form">
                <input value={installDirInput} onChange={(e) => setInstallDirInput(e.target.value)} />
                <button
                  className="btn btn-glass"
                  disabled={!tauri}
                  onClick={async () => {
                    try {
                      const updated = await setInstallDir(installDirInput);
                      setSettings(updated);
                      setStatusBanner({ kind: "info", text: "Carpeta de instalación actualizada." });
                    } catch (err) {
                      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "Error" });
                    }
                  }}
                >
                  Guardar
                </button>
              </div>
            </div>

            <details className="glass-panel advanced-panel">
              <summary className="advanced-summary">
                <span>Opciones avanzadas (listas comunitarias y conexión)</span>
                <ChevronDown size={16} />
              </summary>

              <div className="advanced-body">
                <div>
                  <h4>
                    <Globe size={15} /> Listas de juegos suscritas
                  </h4>
                  <p className="muted">
                    Puedes añadir catálogos creados por la comunidad usando un enlace HTTPS. Aparecerán marcados como{" "}
                    <strong>Externo</strong>.
                  </p>
                  <div className="library-stack compact-stack">
                    {feeds.map((f) => (
                      <div key={f.id} className="library-row compact">
                        <div>
                          <strong>
                            {f.name}{" "}
                            <span className={`eyebrow-pill ${f.official ? "eyebrow-green" : "eyebrow-gold"}`}>
                              {f.official ? "Oficial" : "Externo"}
                            </span>
                          </strong>
                          <p className="muted mono">{f.url}</p>
                        </div>
                        {!f.official && (
                          <button className="btn btn-danger" onClick={() => handleRemoveFeed(f.id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <form className="inline-form" onSubmit={handleAddFeed}>
                    <input
                      placeholder="Nombre de la lista"
                      value={newFeedName}
                      onChange={(e) => setNewFeedName(e.target.value)}
                    />
                    <input
                      placeholder="https://ejemplo.com/catalog.json"
                      value={newFeedUrl}
                      onChange={(e) => setNewFeedUrl(e.target.value)}
                      required
                    />
                    <button className="btn btn-hero" type="submit">
                      Añadir
                    </button>
                  </form>
                </div>

                <div>
                  <h4>
                    <KeyRound size={15} /> Token opcional de GitHub
                  </h4>
                  <p className="muted">
                    Solo necesario si haces muchas consultas seguidas. Se guarda cifrado en Windows (
                    <strong>{settings.hasGithubToken ? "Configurado" : "No configurado"}</strong>).
                  </p>
                  <div className="inline-form">
                    <input
                      type="password"
                      placeholder="github_pat_... (solo lectura)"
                      value={patInput}
                      onChange={(e) => setPatInput(e.target.value)}
                    />
                    <button
                      className="btn btn-hero"
                      disabled={!tauri || !patInput.trim()}
                      onClick={async () => {
                        try {
                          await saveGithubToken(patInput.trim());
                          setPatInput("");
                          setSettings((s) => ({ ...s, hasGithubToken: true }));
                          setStatusBanner({ kind: "info", text: "Token guardado de forma segura." });
                        } catch (err) {
                          setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "Error" });
                        }
                      }}
                    >
                      Guardar
                    </button>
                    {settings.hasGithubToken && (
                      <button
                        className="btn btn-danger"
                        onClick={async () => {
                          await deleteGithubToken();
                          setSettings((s) => ({ ...s, hasGithubToken: false }));
                        }}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </details>
          </section>
        )}
      </main>

      {/* Game Detail Console Blade */}
      {selected &&
        (() => {
          type MediaItem =
            | { kind: "video"; youtubeId: string; thumb: string; title: string; url: string }
            | { kind: "image"; url: string; caption: string };
          const mediaItems: MediaItem[] = [];
          if (selected.trailer) {
            mediaItems.push({
              kind: "video",
              youtubeId: selected.trailer.youtubeId,
              thumb: `https://i.ytimg.com/vi/${selected.trailer.youtubeId}/hqdefault.jpg`,
              title: selected.trailer.title ?? `Video de ${selected.title}`,
              url: selected.trailer.url,
            });
          }
          if (selected.cover.url) {
            mediaItems.push({ kind: "image", url: selected.cover.url, caption: `Carátula de ${selected.title}` });
          }
          for (const shot of selected.screenshots ?? []) {
            if (shot.url !== selected.cover.url) {
              mediaItems.push({ kind: "image", url: shot.url, caption: shot.caption ?? selected.title });
            }
          }
          const currentMedia = mediaItems[activeMediaIdx] ?? mediaItems[0];
          const selectedLocal = installedBySlug.get(selected.slug);
          const selectedWebPlayable = isWebPlayable(selected);

          return (
            <div className="modal-backdrop" onClick={() => setSelected(null)}>
              <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
                <button className="modal-close" onClick={() => setSelected(null)} aria-label="Cerrar">
                  <X size={18} />
                </button>

                <div className="modal-header-bar">
                  <div>
                    <h2>{selected.title}</h2>
                    <div className="hero-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>
                      {selectedWebPlayable ? (
                        <span className="eyebrow-pill eyebrow-web">
                          <Globe size={12} /> Web gratis
                        </span>
                      ) : (
                        <span className="eyebrow-pill eyebrow-green">
                          <ShieldCheck size={12} /> Gratis
                        </span>
                      )}
                      {selected.trust.catalogVerified ? (
                        <span className="eyebrow-pill eyebrow-blue">Selección oficial</span>
                      ) : (
                        <span className="eyebrow-pill eyebrow-gold">
                          <AlertTriangle size={12} /> Lista externa
                        </span>
                      )}
                      {selected.releases[0]?.assets[0] && (
                        <span className="eyebrow-pill eyebrow-neutral">
                          {formatBytes(selected.releases[0].assets[0].size)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="score-ring">
                    <strong>{selected.quality.score}</strong>
                    <span>pts</span>
                  </div>
                </div>

                {currentMedia && (
                  <div className="media-gallery">
                    <div className="media-stage">
                      {currentMedia.kind === "video" ? (
                        playingVideo ? (
                          <iframe
                            className="video-frame"
                            src={`https://www.youtube-nocookie.com/embed/${currentMedia.youtubeId}?autoplay=1&rel=0`}
                            title={currentMedia.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        ) : (
                          <button
                            type="button"
                            className="video-poster"
                            style={{ backgroundImage: `url("${currentMedia.thumb}")` }}
                            onClick={() => setPlayingVideo(true)}
                          >
                            <span className="video-play-btn">
                              <Play size={28} />
                            </span>
                            <span className="video-caption">{currentMedia.title}</span>
                          </button>
                        )
                      ) : (
                        <figure className="shot-figure">
                          <img src={currentMedia.url} alt={currentMedia.caption} />
                          <figcaption>{currentMedia.caption}</figcaption>
                        </figure>
                      )}
                    </div>

                    {mediaItems.length > 1 && (
                      <div className="media-thumbs">
                        {mediaItems.map((item, idx) => (
                          <button
                            key={item.kind === "video" ? `yt-${item.youtubeId}` : item.url}
                            type="button"
                            className={`media-thumb ${idx === activeMediaIdx ? "active" : ""}`}
                            style={{
                              backgroundImage: `url("${item.kind === "video" ? item.thumb : item.url}")`,
                            }}
                            onClick={() => {
                              setActiveMediaIdx(idx);
                              setPlayingVideo(false);
                            }}
                            title={item.kind === "video" ? item.title : item.caption}
                          >
                            {item.kind === "video" && (
                              <span className="thumb-play">
                                <Play size={14} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="modal-content">
                  <div className="modal-actions">
                    {selectedWebPlayable ? (
                      <button
                        type="button"
                        className="btn btn-hero btn-web-play"
                        onClick={() => void handleOpenExternal(selected.playUrl)}
                      >
                        <Play size={15} /> Jugar ahora (Web)
                      </button>
                    ) : selectedLocal ? (
                      <button
                        className="btn btn-hero"
                        onClick={() => {
                          setSelected(null);
                          setConfirmLaunch({ game: selectedLocal, title: selected.title });
                        }}
                      >
                        <Play size={15} /> Jugar ahora
                      </button>
                    ) : (
                      <button className="btn btn-hero" onClick={() => void handleInstall(selected)}>
                        <Download size={15} /> Instalar gratis
                      </button>
                    )}
                    {selected.trailer && (
                      <button
                        type="button"
                        className="btn btn-glass"
                        onClick={() => void handleOpenExternal(selected.trailer?.url)}
                      >
                        <Film size={14} /> Ver en YouTube
                      </button>
                    )}
                    {selected.itchUrl && (
                      <button
                        type="button"
                        className="btn btn-glass"
                        onClick={() => void handleOpenExternal(selected.itchUrl)}
                      >
                        <ExternalLink size={14} /> Página en itch.io
                      </button>
                    )}
                    {selected.repoUrl && selected.repoUrl !== selected.playUrl && (
                      <button
                        type="button"
                        className="btn btn-glass"
                        onClick={() => void handleOpenExternal(selected.repoUrl)}
                      >
                        <ExternalLink size={14} /> {selected.repo ? "Sitio oficial / código" : "Sitio oficial"}
                      </button>
                    )}
                  </div>

                  <div className="about-block">
                    <h4>Sobre este juego</h4>
                    <p className="description-text">{selected.description ?? selected.summary}</p>
                  </div>

                  {selected.highlights && selected.highlights.length > 0 && (
                    <div className="highlights-block">
                      <h4>¿Qué hace y qué ofrece?</h4>
                      <ul className="highlights-list">
                        {selected.highlights.map((h) => (
                          <li key={h}>
                            <CheckCircle2 size={15} /> <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <details className="tech-details">
                    <summary>
                      <span>Información técnica, integridad y licencia</span>
                      <ChevronDown size={15} />
                    </summary>
                    <div className="tech-details-body">
                      <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                        {selectedWebPlayable ? (
                          <span className="eyebrow-pill eyebrow-green">
                            <Globe size={12} /> Ejecución directa en navegador (HTTPS)
                          </span>
                        ) : selected.trust.hostDigestPresent ? (
                          <span className="eyebrow-pill eyebrow-green">
                            <ShieldCheck size={12} /> Integridad SHA-256 verificable
                          </span>
                        ) : (
                          <span className="eyebrow-pill eyebrow-gold">
                            <AlertTriangle size={12} /> Sin huella SHA-256 publicada
                          </span>
                        )}
                        <span className="eyebrow-pill eyebrow-neutral">Licencia: {selected.license}</span>
                        <span className="eyebrow-pill eyebrow-neutral mono">{selected.id}</span>
                      </div>

                      <div className="breakdown">
                        <h4>Desglose de valoración</h4>
                        {(
                          [
                            ["Recepción pública", selected.quality.breakdown.reception, 40],
                            ["Actividad y soporte", selected.quality.breakdown.maintenance, 20],
                            ["Documentación y licencia", selected.quality.breakdown.docsLicense, 15],
                            ["Presentación", selected.quality.breakdown.coverAssets, 10],
                            ["Seguridad", selected.quality.breakdown.safety, 15],
                          ] as const
                        ).map(([label, val, max]) => (
                          <div key={label} className="metric-bar">
                            <span>{label}</span>
                            <div className="progress-track">
                              <div className="progress-fill" style={{ width: `${(val / max) * 100}%` }} />
                            </div>
                            <small>
                              {val}/{max}
                            </small>
                          </div>
                        ))}
                      </div>

                      {selected.releases[0]?.assets[0] && (
                        <div className="asset-box">
                          <strong>Versión para Windows ({selected.releases[0].version})</strong>
                          <p className="muted mono">
                            {selected.releases[0].assets[0].name} · {formatBytes(selected.releases[0].assets[0].size)}
                          </p>
                          <p className="muted mono sha-line">
                            SHA-256: {selected.releases[0].assets[0].sha256 ?? "No publicado por el host"}
                          </p>
                        </div>
                      )}

                      <p className="legal-note">
                        {selected.title} pertenece a sus autores originales y se distribuye bajo licencia{" "}
                        <strong>{selected.license}</strong>.
                      </p>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          );
        })()}

      {confirmLaunch && (
        <div className="modal-backdrop" onClick={() => setConfirmLaunch(null)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <h3 className="launch-title">
                <ShieldAlert size={18} /> ¿Listo para jugar {confirmLaunch.title}?
              </h3>
              <p className="description-text">
                Es la primera vez que abres este juego en tu PC. GitArcade ya verificó que los archivos llegaron
                íntegros desde su fuente oficial.
              </p>
              <details className="tech-details">
                <summary>
                  <span>Ver detalles del archivo</span>
                  <ChevronDown size={14} />
                </summary>
                <div className="tech-details-body">
                  <p className="muted mono">{confirmLaunch.game.entrypoint}</p>
                  <p className="muted mono sha-line">SHA-256: {confirmLaunch.game.sha256}</p>
                </div>
              </details>
              <div className="modal-actions">
                <button className="btn btn-hero" onClick={() => void handleConfirmedLaunch(confirmLaunch.game)}>
                  <Play size={14} /> Abrir juego
                </button>
                <button className="btn btn-glass" onClick={() => setConfirmLaunch(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
