import type { SetupReport } from "../lib/api";
import type { UpdateState } from "../lib/updater";
import { Logo } from "../components/Logo";
import { UpdateBanner } from "../components/UpdateBanner";
import styles from "./Library.module.css";

interface Props {
  report: SetupReport | null;
  update: UpdateState;
  onInstallUpdate: () => void;
  onOpenSetup: () => void;
  version: string;
}

/** The main window: albums in the sidebar, the selected album's photos on the right. */
export function Library({ report, update, onInstallUpdate, onOpenSetup, version }: Props) {
  const claude = report?.checks.find((c) => c.id === "claude");
  const mcp = report?.checks.find((c) => c.id === "mcp");

  return (
    <div className={styles.window}>
      <nav aria-label="Library" className={styles.sidebar}>
        <div className="titlebar" data-tauri-drag-region />
        <div className={styles.brand}>
          <Logo size={28} />
        </div>
        <div className={styles.section}>
          <h2 className={styles.label}>Albums</h2>
          <button type="button" className={styles.addAlbum} disabled title="Coming in the next milestone">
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
          <span className={styles.version}>Version {version}</span>
        </div>
      </nav>

      <main className={styles.main}>
        <div className="titlebar" data-tauri-drag-region />
        <div className={styles.empty}>
          <h1>No albums yet</h1>
          <p>
            An album is a folder of photos on your Mac. Gradewell reads it in place, nothing is imported, and keeps its work in a hidden
            <code>.gradewell</code> folder beside your photos until you keep a version.
          </p>
        </div>
      </main>
    </div>
  );
}
