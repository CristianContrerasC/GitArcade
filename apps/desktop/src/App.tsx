import React, { useEffect, useMemo, useState } from "react";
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
  Trash2,
  X,
} from "lucide-react";
import {
  DEFAULT_FEEDS,
  filterAndSortGames,
  formatBytes,
  gradientForSlug,
  normalizeFeedGames,
  type FeedSubscription,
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

  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "itch_github" | "github_oss" | "community">("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"score" | "stars" | "downloads" | "title">("score");

  const [selected, setSelected] = useState<CatalogGame | null>(null);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [playingVideo, setPlayingVideo] = useState(false);
  const [confirmLaunch, setConfirmLaunch] = useState<{ game: InstalledGame; title: string } | null>(null);

  const [newFeedName, setNewFeedName] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [installDirInput, setInstallDirInput] = useState("");
  const [patInput, setPatInput] = useState("");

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
        setStatusBanner({ kind: "info", text: "Modo offline activo: mostrando catálogo en caché y biblioteca local." });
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
      cleanupDl?.();
      cleanupUpd?.();
    };
  }, []);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) for (const t of g.tags) set.add(t);
    return ["all", ...[...set].sort()];
  }, [games]);

  const visibleGames = useMemo(
    () => filterAndSortGames(games, { query, sourceFilter, tag: tagFilter, sort: sortBy }),
    [games, query, sourceFilter, tagFilter, sortBy],
  );

  const installedBySlug = useMemo(() => {
    const map = new Map<string, InstalledGame>();
    for (const item of installed) map.set(item.slug, item);
    return map;
  }, [installed]);

  const activeDownloads = Object.values(progressMap);

  async function handleInstall(game: CatalogGame) {
    setStatusBanner(null);
    try {
      setTab("downloads");
      const rec = await downloadAndInstall(game);
      setInstalled((prev) => [...prev.filter((i) => i.slug !== rec.slug), rec]);
      setStatusBanner({ kind: "info", text: `${game.title} instalado y verificado.` });
    } catch (err) {
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "Falló la instalación." });
    }
  }

  async function handleVerify(slug: string) {
    try {
      const res = await verifyIntegrity(slug);
      setStatusBanner({ kind: res.ok ? "info" : "error", text: res.message });
    } catch (err) {
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "Error verificando integridad." });
    }
  }

  async function handleConfirmedLaunch(game: InstalledGame) {
    try {
      await launchGame(game.slug, true);
      setConfirmLaunch(null);
      setInstalled((prev) => prev.map((i) => (i.slug === game.slug ? { ...i, confirmedByUser: true } : i)));
    } catch (err) {
      setConfirmLaunch(null);
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "No se pudo ejecutar el juego." });
    }
  }

  async function handleUninstall(slug: string) {
    try {
      await uninstallGame(slug);
      setInstalled((prev) => prev.filter((i) => i.slug !== slug));
      setStatusBanner({ kind: "info", text: "Juego desinstalado de la biblioteca local." });
    } catch (err) {
      setStatusBanner({ kind: "error", text: err instanceof Error ? err.message : "Error al desinstalar." });
    }
  }

  function handleAddFeed(e: React.FormEvent) {
    e.preventDefault();
    const url = newFeedUrl.trim();
    if (!url.startsWith("https://")) {
      setStatusBanner({ kind: "error", text: "Los feeds comunitarios deben usar HTTPS." });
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
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Gamepad2 size={20} />
          </div>
          <div>
            <strong>GitArcade</strong>
            <span>v0.1.3</span>
          </div>
        </div>

        <nav className="nav">
          <button className={tab === "discover" ? "active" : ""} onClick={() => setTab("discover")}>
            <Compass size={17} /> Explorar
          </button>
          <button className={tab === "library" ? "active" : ""} onClick={() => setTab("library")}>
            <Library size={17} /> Biblioteca <em className="count">{installed.length}</em>
          </button>
          <button className={tab === "downloads" ? "active" : ""} onClick={() => setTab("downloads")}>
            <Download size={17} /> Descargas{" "}
            {activeDownloads.length > 0 && <em className="count">{activeDownloads.length}</em>}
          </button>
          <button className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>
            <Settings size={17} /> Ajustes
          </button>
        </nav>

        <div className="sidebar-footer">
          <span className={`env-pill ${tauri ? "native" : "preview"}`}>
            {tauri ? "Listo para jugar" : "Vista previa"}
          </span>
          <label className="offline-toggle">
            <input type="checkbox" checked={offlineMode} onChange={(e) => setOfflineMode(e.target.checked)} />
            Sin conexión
          </label>
        </div>
      </aside>

      <main className="content">
        <header className="topbar">
          <div className="search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Buscar juegos, géneros o palabras clave..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button className="btn btn-ghost" onClick={() => void refreshAll()} disabled={loading}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> Actualizar
          </button>
        </header>

        {appUpdate?.updateAvailable && (
          <div className="banner banner-update">
            <div>
              <strong>¡Nueva versión de GitArcade disponible (v{appUpdate.latestVersion})!</strong>
              {updateProgress ? (
                <p className="muted">
                  {updateProgress.stage === "launching"
                    ? "Abriendo instalador..."
                    : `Descargando: ${formatBytes(updateProgress.downloadedBytes)} / ${formatBytes(
                        updateProgress.totalBytes || appUpdate.sizeBytes,
                      )}`}
                </p>
              ) : (
                <p className="muted">Actualiza desde aquí sin volver a descargar manualmente.</p>
              )}
            </div>
            <button
              className="btn btn-primary"
              disabled={Boolean(updateProgress)}
              onClick={() => void handleInstallAppUpdate()}
            >
              <Download size={14} /> {updateProgress ? "Actualizando..." : "Actualizar ahora"}
            </button>
          </div>
        )}

        {statusBanner && (
          <div className={`banner banner-${statusBanner.kind}`}>
            <span>{statusBanner.text}</span>
            <button onClick={() => setStatusBanner(null)} aria-label="Cerrar aviso">
              <X size={14} />
            </button>
          </div>
        )}

        {tab === "discover" && (
          <section>
            <div className="hero">
              <div>
                <h1>Descubre grandes juegos gratuitos para PC</h1>
                <p>
                  Una selección de los mejores juegos gratis elegidos por su calidad y buena recepción. Elige el que te
                  guste, instálalo y juega en un clic.
                </p>
              </div>
              <div className="hero-stats">
                <div>
                  <strong>{games.length}</strong>
                  <span>Juegos gratis</span>
                </div>
                <div>
                  <strong>{games.filter((g) => g.quality.tier === "featured").length}</strong>
                  <span>Destacados</span>
                </div>
              </div>
            </div>

            <div className="filters">
              <div className="chip-row">
                {(
                  [
                    ["all", "Todos"],
                    ["itch_github", "Indies"],
                    ["github_oss", "Clásicos libres"],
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
                      {t === "all" ? "Todos los géneros" : t}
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

            {visibleGames.length === 0 ? (
              <div className="empty-state">
                <Sparkles size={28} />
                <h3>No encontramos juegos con ese filtro</h3>
                <p>
                  Prueba con otra búsqueda o pulsa <strong>Actualizar</strong> para recargar la lista de juegos.
                </p>
              </div>
            ) : (
              <div className="game-grid">
                {visibleGames.map((game) => {
                  const local = installedBySlug.get(game.slug);
                  return (
                    <article
                      key={game.id}
                      className="game-card"
                      onClick={() => {
                        setSelected(game);
                        setActiveMediaIdx(0);
                        setPlayingVideo(false);
                      }}
                    >
                      <div
                        className="card-cover"
                        style={
                          game.cover.url
                            ? { backgroundImage: `url("${game.cover.url}")` }
                            : { background: gradientForSlug(game.slug) }
                        }
                      >
                        {!game.cover.url && <span className="cover-monogram">{game.title.slice(0, 2).toUpperCase()}</span>}
                        <span className={`score-badge tier-${game.quality.tier}`}>{game.quality.score}</span>
                        <div className="media-pills">
                          {game.trailer && (
                            <span className="media-pill" title="Incluye video de YouTube">
                              <Film size={11} /> Video
                            </span>
                          )}
                          {game.screenshots && game.screenshots.length > 0 && (
                            <span className="media-pill" title="Capturas de pantalla">
                              <ImageIcon size={11} /> {game.screenshots.length}
                            </span>
                          )}
                        </div>
                        {local && <span className="installed-pill">Instalado</span>}
                      </div>
                      <div className="card-body">
                        <h3>{game.title}</h3>
                        <p>{game.summary}</p>
                        <div className="trust-row">
                          {game.tags.slice(0, 2).map((tag) => (
                            <span key={tag} className="badge badge-license">
                              {tag}
                            </span>
                          ))}
                          {game.trust.catalogVerified ? (
                            <span className="badge badge-hash" title="Descarga verificada y segura">
                              <ShieldCheck size={12} /> Gratis
                            </span>
                          ) : (
                            <span className="badge badge-community" title="Añadido desde una lista externa">
                              <ShieldAlert size={12} /> Externo
                            </span>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === "library" && (
          <section>
            <h2 className="section-title">Tu Biblioteca</h2>
            {installed.length === 0 ? (
              <div className="empty-state">
                <FolderOpen size={28} />
                <h3>Tu biblioteca está vacía</h3>
                <p>Explora el catálogo, elige un juego y pulsa Instalar para empezar a jugar.</p>
              </div>
            ) : (
              <div className="list-stack">
                {installed.map((item) => {
                  const catalogMatch = games.find((g) => g.slug === item.slug);
                  const latestVer = catalogMatch?.releases[0]?.version;
                  const hasUpdate = latestVer && latestVer !== item.version;
                  return (
                    <div key={item.id} className="list-row">
                      <div>
                        <strong>{item.title}</strong>
                        <p className="muted">
                          Versión {item.version}
                          {hasUpdate && <span className="update-tag">Nueva versión {latestVer}</span>}
                        </p>
                      </div>
                      <div className="row-actions">
                        <button
                          className="btn btn-primary"
                          onClick={() => setConfirmLaunch({ game: item, title: item.title })}
                        >
                          <Play size={14} /> Jugar
                        </button>
                        {hasUpdate && catalogMatch && (
                          <button className="btn btn-ghost" onClick={() => void handleInstall(catalogMatch)}>
                            <Download size={14} /> Actualizar
                          </button>
                        )}
                        <button className="btn btn-ghost" onClick={() => void handleVerify(item.slug)}>
                          <ShieldCheck size={14} /> Verificar
                        </button>
                        <button className="btn btn-danger" onClick={() => void handleUninstall(item.slug)}>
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
          <section>
            <h2 className="section-title">Descargas</h2>
            {activeDownloads.length === 0 ? (
              <div className="empty-state">
                <Download size={28} />
                <h3>No hay descargas en curso</h3>
                <p>Aquí verás el progreso cuando instales o actualices un juego.</p>
              </div>
            ) : (
              <div className="list-stack">
                {activeDownloads.map((d) => {
                  const pct = d.totalBytes > 0 ? Math.min(100, Math.round((d.downloadedBytes / d.totalBytes) * 100)) : 0;
                  return (
                    <div key={d.slug} className="list-row column">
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
          <section className="settings-grid">
            <div className="panel">
              <h3>
                <RefreshCw size={16} /> Actualizaciones de GitArcade
              </h3>
              <p className="muted">
                Versión instalada: <strong>v0.1.3</strong>.{" "}
                {appUpdate?.updateAvailable
                  ? `Hay una nueva versión disponible (v${appUpdate.latestVersion}).`
                  : "GitArcade busca actualizaciones automáticamente al abrirse."}
              </p>
              <div className="row-actions" style={{ marginTop: 10 }}>
                <button
                  className="btn btn-ghost"
                  disabled={!tauri || checkingUpdate}
                  onClick={() => void handleCheckAppUpdate(false)}
                >
                  <RefreshCw size={14} className={checkingUpdate ? "spin" : ""} /> Buscar actualizaciones
                </button>
                {appUpdate?.updateAvailable && (
                  <button
                    className="btn btn-primary"
                    disabled={Boolean(updateProgress)}
                    onClick={() => void handleInstallAppUpdate()}
                  >
                    <Download size={14} /> Actualizar a v{appUpdate.latestVersion}
                  </button>
                )}
              </div>
            </div>

            <div className="panel">
              <h3>
                <FolderOpen size={16} /> Carpeta donde se instalan tus juegos
              </h3>
              <p className="muted">Elige en qué carpeta de tu PC quieres guardar los juegos que descargues.</p>
              <div className="inline-form">
                <input value={installDirInput} onChange={(e) => setInstallDirInput(e.target.value)} />
                <button
                  className="btn btn-ghost"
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

            <details className="panel advanced-panel">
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
                  <div className="list-stack">
                    {feeds.map((f) => (
                      <div key={f.id} className="list-row compact">
                        <div>
                          <strong>
                            {f.name}{" "}
                            <span className={`badge ${f.official ? "badge-official" : "badge-community"}`}>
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
                    <button className="btn btn-primary" type="submit">
                      Añadir
                    </button>
                  </form>
                </div>

                <div>
                  <h4>
                    <KeyRound size={15} /> Token opcional de GitHub
                  </h4>
                  <p className="muted">
                    Solo necesario si haces muchísimas consultas seguidas. Se guarda de forma cifrada en Windows (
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
                      className="btn btn-primary"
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

      {selected && (() => {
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

        return (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelected(null)}>
              <X size={18} />
            </button>

            <div className="modal-header-bar">
              <div>
                <h2>{selected.title}</h2>
                <div className="trust-row">
                  <span className="badge badge-hash">
                    <ShieldCheck size={12} /> Gratis
                  </span>
                  {selected.trust.catalogVerified ? (
                    <span className="badge badge-official">Selección oficial</span>
                  ) : (
                    <span className="badge badge-community">
                      <AlertTriangle size={12} /> Lista externa
                    </span>
                  )}
                  {selected.releases[0]?.assets[0] && (
                    <span className="badge badge-license">
                      {formatBytes(selected.releases[0].assets[0].size)}
                    </span>
                  )}
                </div>
              </div>
              <span className={`score-badge-inline tier-${selected.quality.tier}`}>
                {selected.quality.score} / 100
              </span>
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
                <button className="btn btn-primary" onClick={() => void handleInstall(selected)}>
                  <Download size={15} /> Instalar gratis
                </button>
                {selected.trailer && (
                  <a className="btn btn-ghost" href={selected.trailer.url} target="_blank" rel="noreferrer">
                    <Film size={14} /> Ver en YouTube
                  </a>
                )}
                {selected.itchUrl && (
                  <a className="btn btn-ghost" href={selected.itchUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> Página en itch.io
                  </a>
                )}
                <a className="btn btn-ghost" href={selected.repoUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} /> Sitio oficial / código
                </a>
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
                        <CheckCircle2 size={14} /> <span>{h}</span>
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
                  <div className="trust-row">
                    {selected.trust.hostDigestPresent ? (
                      <span className="badge badge-hash">
                        <ShieldCheck size={12} /> Integridad SHA-256 verificable
                      </span>
                    ) : (
                      <span className="badge badge-warn">
                        <AlertTriangle size={12} /> Sin huella SHA-256 publicada
                      </span>
                    )}
                    <span className="badge badge-license">Licencia: {selected.license}</span>
                    <span className="badge badge-license mono">{selected.id}</span>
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
              <h3>
                <Play size={18} /> ¿Listo para jugar {confirmLaunch.title}?
              </h3>
              <p>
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
                <button className="btn btn-primary" onClick={() => void handleConfirmedLaunch(confirmLaunch.game)}>
                  <Play size={14} /> Abrir juego
                </button>
                <button className="btn btn-ghost" onClick={() => setConfirmLaunch(null)}>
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
