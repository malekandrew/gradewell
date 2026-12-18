import { useEffect, useMemo } from "react";
import type { Album } from "../lib/api";
import { useSelection } from "../lib/useSelection";
import { inApp } from "../lib/api";
import type { PhotosState } from "../lib/useAlbums";
import { PhotoTile } from "../components/PhotoTile";
import { ProfilePicker } from "../components/ProfilePicker";
import type { ProfileList } from "../lib/api";
import type { useGrading } from "../lib/useGrading";
import { GradingBar } from "../components/GradingBar";
import styles from "./AlbumView.module.css";

interface Props {
  album: Album;
  photos: PhotosState;
  onRefresh: () => void;
  onRemove: () => void;
  profiles: ProfileList | null;
  onChooseProfile: (id: string) => void;
  onManageProfiles: () => void;
  grading: ReturnType<typeof useGrading>;
  /** Opens the review view at a graded photo. */
  onReview: (photoId: string) => void;
  /** Versions ticked to keep in this album, by photo. */
  picks: Record<string, string[]>;
  /** Opens the keep summary for everything ticked. */
  onKeepTicked: () => void;
  /** The review view is open on top: leave the keyboard to it. */
  paused: boolean;
}

/** One album: its header and a grid of its photos, read in place. */
export function AlbumView({ album, photos, onRefresh, onRemove, profiles, onChooseProfile, onManageProfiles, grading, onReview, picks, onKeepTicked, paused }: Props) {
  const count = photos.kind === "ready" ? photos.photos.length : null;
  const list = useMemo(() => (photos.kind === "ready" ? photos.photos : []), [photos]);
  const ids = useMemo(() => list.map((p) => p.id), [list]);
  const selection = useSelection(ids);
  const { clear, selectAll } = selection;

  // A new album starts with nothing selected.
  useEffect(() => clear(), [album.id, clear]);

  // ⌘A selects every photo, Escape clears the selection.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        selectAll();
      } else if (e.key === "Escape") {
        clear();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectAll, clear, paused]);

  const n = selection.selected.size;
  const graded = list.filter((p) => p.job?.status === "done" && p.job.versions.length > 0);
  // Review starts at the first selected graded photo, or the first graded one.
  const tickedPhotos = graded.filter((p) => (picks[p.id]?.length ?? 0) > 0).length;
  const reviewStart = graded.find((p) => selection.selected.has(p.id)) ?? graded[0];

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
            {count !== null && ` · ${count} ${count === 1 ? "photo" : "photos"}`}
            {n > 0 ? ` · ${n} selected` : " · read in place, nothing imported"}
          </span>
        </div>
        <button type="button" className="btn" onClick={onRefresh} aria-label="Refresh album" title="Refresh album">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
          </svg>
        </button>
        <button type="button" className="btn" onClick={() => void confirmRemove()} aria-label="Remove album" title="Remove album">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
          </svg>
        </button>
        <button
          type="button"
          className="btn"
          onClick={selection.allSelected ? selection.clear : selection.selectAll}
          disabled={ids.length === 0}
        >
          {selection.allSelected ? "Select none" : "Select all"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!reviewStart}
          onClick={() => reviewStart && onReview(reviewStart.id)}
          title={reviewStart ? "Compare versions and keep the ones you like" : "Grade photos first"}
        >
          {graded.length > 0 ? `Review ${graded.length}` : "Review"}
        </button>
        {tickedPhotos > 0 && (
          <button type="button" className="btn" onClick={onKeepTicked} title="See everything you ticked and keep it all at once">
            Keep ticked ({tickedPhotos})
          </button>
        )}
        <ProfilePicker list={profiles} onChoose={onChooseProfile} onManage={onManageProfiles} />
        <button
          type="button"
          className="btn btn-primary"
          disabled={n === 0 || !profiles}
          title={n === 0 ? "Select photos to grade" : undefined}
          onClick={() => {
            void grading.start(album.id, [...selection.selected]).catch((e) => alert(String(e)));
            selection.clear();
          }}
        >
          {n === 0 ? "Grade photos" : `Grade ${n} ${n === 1 ? "photo" : "photos"}`}
        </button>
      </header>

      {grading.progress?.running && <GradingBar progress={grading.progress} onCancel={() => void grading.cancel()} />}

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
              <PhotoTile
                key={p.id}
                photo={p}
                index={i}
                selected={selection.selected.has(p.id)}
                live={grading.statuses[`${album.id}/${p.id}`]}
                onToggle={(index, e) => selection.toggle(index, e.shiftKey)}
                onOpen={() => onReview(p.id)}
                ticked={picks[p.id]?.length ?? 0}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
