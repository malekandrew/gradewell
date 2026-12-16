import { Logo } from "../components/Logo";
import styles from "./Library.module.css";

interface Props {
  version: string;
}

/** The main window: albums in the sidebar, the selected album's photos on the right. */
export function Library({ version }: Props) {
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
