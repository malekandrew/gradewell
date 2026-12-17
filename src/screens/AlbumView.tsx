import type { Album } from "../lib/api";
import { inApp } from "../lib/api";
import type { PhotosState } from "../lib/useAlbums";
import { PhotoTile } from "../components/PhotoTile";
import styles from "./AlbumView.module.css";

interface Props {
  album: Album;
  photos: PhotosState;
  onRefresh: () => void;
  onRemove: () => void;
}

/** One album: its header and a grid of its photos, read in place. */
export function AlbumView({ album, photos, onRefresh, onRemove }: Props) {
  const count = photos.kind === "ready" ? photos.photos.length : null;

  const confirmRemove = async () => {
    const message = `Remove “${album.name}” from Gradewell? The folder and its photos stay where they are.`;
    let ok = true;
    if (inApp) {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      ok = await ask(message, { title: "Remove album", kind: "warning", okLabel: "Remove", cancelLabel: "Cancel" });
    }
    if (ok) onRemove();
  };

  return (
    <>
      <header className={styles.header}>
        <div className={styles.titles}>
          <h1>{album.name}</h1>
          <span className={styles.sub}>
            {album.path}
            {count !== null && ` · ${count} ${count === 1 ? "photo" : "photos"}`} · read in place, nothing imported
          </span>
        </div>
        <button type="button" className="btn" onClick={onRefresh} aria-label="Refresh album">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </button>
        <button type="button" className="btn" onClick={() => void confirmRemove()}>
          Remove album
        </button>
      </header>

      <div className={styles.body}>
        {photos.kind === "loading" && <p className={styles.note}>Reading the folder…</p>}
        {photos.kind === "error" && (
          <div className={styles.note}>
            <p>Gradewell couldn’t read this folder: {photos.message}</p>
            <p>If it was moved or renamed, remove the album and add the folder again.</p>
          </div>
        )}
        {photos.kind === "ready" && photos.photos.length === 0 && (
          <p className={styles.note}>No photos in this folder. Gradewell looks for RAW, JPEG, HEIC, PNG and TIFF files at its top level.</p>
        )}
        {photos.kind === "ready" && photos.photos.length > 0 && (
          <div className={styles.grid}>
            {photos.photos.map((p, i) => (
              <PhotoTile key={p.id} photo={p} index={i} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
