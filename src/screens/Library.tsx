import { getSettings, inApp, onMenu, type Settings, type SetupReport } from "../lib/api";
import { useAlbums } from "../lib/useAlbums";
import { useProfiles } from "../lib/useProfiles";
import { useCallback, useEffect, useState } from "react";
import { useGrading } from "../lib/useGrading";
import { ProfileManager } from "./ProfileManager";
import { SettingsWindow, type Section } from "./SettingsWindow";
import { AlbumView } from "./AlbumView";
import { Review } from "./Review";
import { KeepSummary } from "./KeepSummary";
import { usePicks } from "../lib/usePicks";
import { useMarks } from "../lib/useMarks";
import type { UpdateState } from "../lib/updater";
import { Logo } from "../components/Logo";
import { SHOW_TIPS } from "../components/FirstRunTips";
import { UpdateBanner } from "../components/UpdateBanner";
import styles from "./Library.module.css";

interface Props {
  report: SetupReport | null;
  update: UpdateState;
  onInstallUpdate: () => void;
  onCheckUpdates: () => void;
  onOpenSetup: () => void;
  version: string;
  skillsVersion: string | null;
}

/** The main window: albums in the sidebar, the selected album's photos on the right. */
export function Library({ report, update, onInstallUpdate, onCheckUpdates, onOpenSetup, version, skillsVersion }: Props) {
  const claude = report?.checks.find((c) => c.id === "claude");
  const mcp = report?.checks.find((c) => c.id === "mcp");
  const albums = useAlbums();
  const profiles = useProfiles();
  const [managing, setManaging] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [summary, setSummary] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<Section | null>(null);
  const picks = usePicks();
  const marks = useMarks();
  const { current, rescan } = albums;
  const currentId = current?.id;

  useEffect(() => {
    void getSettings().then(setSettings).catch(() => setSettings(null));
  }, []);

  // The menu bar's items for the UI.
  const { add } = albums;
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    void onMenu((item) => {
      switch (item) {
        case "settings":
          return setSettingsOpen("grading");
        case "check-updates":
          onCheckUpdates();
          return setSettingsOpen("updates");
        case "add-album":
          return void add();
        case "refresh":
          return currentId && void rescan(currentId);
        case "keyboard":
          // The album view and the review each show their own guide on "?".
          return window.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }));
        case "setup":
          return onOpenSetup();
        case "tips":
          return window.dispatchEvent(new Event(SHOW_TIPS));
      }
    }).then((f) => (gone ? f() : (stop = f)));
    return () => {
      gone = true;
      stop?.();
    };
  }, [add, currentId, rescan, onCheckUpdates, onOpenSetup]);

  // ⌘, opens Settings, as in every Mac app.
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === ",") {
        e.preventDefault();
        setSettingsOpen("grading");
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const albumPicks = (currentId && picks.picks[currentId]) || {};
  const grading = useGrading(
    useCallback((albumId: string) => albumId === currentId && void rescan(albumId, true), [currentId, rescan]),
  );

  return (
    <div className={styles.window}>
      <nav aria-label="Library" className={styles.sidebar}>
        <div className="titlebar" data-tauri-drag-region />
        <div className={styles.brand}>
          <Logo size={28} />
        </div>
        <div className={styles.section}>
          <h2 className={styles.label}>Albums</h2>
          {albums.albums.map((a) => (
            <button
              type="button"
              key={a.id}
              className={`${styles.album} ${a.id === albums.current?.id ? styles.albumActive : ""}`}
              aria-current={a.id === albums.current?.id ? "page" : undefined}
              onClick={() => albums.open(a.id)}
              title={a.path}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
              <span className={styles.albumName}>{a.name}</span>
              {albums.counts[a.id] !== undefined && <span className={styles.count}>{albums.counts[a.id]}</span>}
            </button>
          ))}
          <button
            type="button"
            className={styles.addAlbum}
            onClick={() => void albums.add()}
            disabled={!inApp}
            title={inApp ? "Choose a folder of photos" : "Available in the app"}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add album…
          </button>
        </div>

        <div className={styles.footer}>
          <UpdateBanner state={update} onInstall={onInstallUpdate} />
          <button type="button" className={styles.status} onClick={onOpenSetup} aria-label="Open setup check">
            <span className={styles.statusRow}>
              <span className={`dot dot-${claude?.status ?? "checking"}`} aria-hidden="true" />
              {claude?.status === "ready" ? "Claude CLI signed in" : "Claude CLI needs attention"}
            </span>
            <span className={styles.statusRow}>
              <span className={`dot dot-${mcp?.status ?? "checking"}`} aria-hidden="true" />
              {mcp?.status === "ready" ? "LightCraft MCP connected" : "LightCraft MCP not connected"}
            </span>
          </button>
          <div className={styles.footerRow}>
            <span className={styles.version}>Version {version}</span>
            <button type="button" className={styles.settingsButton} onClick={() => setSettingsOpen("grading")} title="Settings (⌘,)">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
              Settings
            </button>
          </div>
        </div>
      </nav>

      <main className={styles.main}>
        <div className="titlebar" data-tauri-drag-region />
        {albums.current ? (
          <AlbumView
            album={albums.current}
            photos={albums.photos}
            onRefresh={() => void albums.rescan(albums.current!.id)}
            onRemove={() => void albums.remove(albums.current!.id)}
            profiles={profiles.list}
            onChooseProfile={(id) => void profiles.choose(id)}
            onManageProfiles={() => setManaging(true)}
            grading={grading}
            onReview={setReviewing}
            picks={albumPicks}
            onKeepTicked={() => setSummary(true)}
            marks={(currentId && marks.marks[currentId]) || {}}
            onMark={(ids, mark) => marks.toggle(albums.current!.id, ids, mark)}
            onClearMarks={(ids) => marks.clear(albums.current!.id, ids)}
            settings={settings}
            onSettings={setSettings}
            paused={reviewing !== null || managing || summary || settingsOpen !== null}
            onOpenSetup={onOpenSetup}
          />
        ) : (
          <div className={styles.empty}>
            <h1>No albums yet</h1>
            <p>
              An album is a folder of photos on your Mac. Gradewell reads it in place, nothing is imported, and keeps its work in a hidden
              <code>.gradewell</code> folder beside your photos until you keep a version.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => void albums.add()} disabled={!inApp}>
              Add album…
            </button>
          </div>
        )}
      </main>
      {reviewing && !summary && albums.current && albums.photos.kind === "ready" && (
        <Review
          key={reviewing}
          album={albums.current}
          photos={albums.photos.photos}
          startId={reviewing}
          picks={albumPicks}
          onTogglePick={(photoId, version) => picks.toggle(albums.current!.id, photoId, version)}
          onFinish={(at) => {
            setReviewing(at);
            setSummary(true);
          }}
          onChanged={() => void rescan(albums.current!.id, true)}
          onClose={() => setReviewing(null)}
        />
      )}
      {summary && albums.current && albums.photos.kind === "ready" && (
        <KeepSummary
          album={albums.current}
          photos={albums.photos.photos}
          picks={albumPicks}
          onSetPicks={(photoId, versions) => picks.set(albums.current!.id, photoId, versions)}
          onClearPicks={(ids) => picks.clear(albums.current!.id, ids)}
          settings={settings}
          onSettings={setSettings}
          onOpenPhoto={(id) => {
            setSummary(false);
            setReviewing(id);
          }}
          onChanged={() => void rescan(albums.current!.id, true)}
          onClose={() => setSummary(false)}
          onFinished={() => {
            setSummary(false);
            setReviewing(null);
          }}
        />
      )}
      {settingsOpen && settings && (
        <SettingsWindow
          key={settingsOpen}
          section={settingsOpen}
          settings={settings}
          onSaved={setSettings}
          update={update}
          onCheckUpdates={onCheckUpdates}
          onInstallUpdate={onInstallUpdate}
          onOpenSetup={() => {
            setSettingsOpen(null);
            onOpenSetup();
          }}
          version={version}
          skillsVersion={skillsVersion}
          onClose={() => setSettingsOpen(null)}
        />
      )}
      {managing && profiles.list && (
        <ProfileManager list={profiles.list} onChange={profiles.reload} onClose={() => setManaging(false)} />
      )}
    </div>
  );
}
