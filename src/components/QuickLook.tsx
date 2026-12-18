import { useEffect, useState } from "react";
import { originalPath, type Album, type Photo } from "../lib/api";
import type { Mark } from "../lib/useMarks";
import { prefetch, useImages } from "../lib/useImages";
import { FIT, Viewer, type View } from "./Viewer";
import styles from "./QuickLook.module.css";

interface Props {
  album: Album;
  photos: Photo[];
  index: number;
  onIndex: (i: number) => void;
  marks: Record<string, Mark>;
  onMark: (photoId: string, mark: Mark | null) => void;
  onClose: () => void;
}

/**
 * A quick large look at photos in the album, to pick the best of a burst:
 * arrows move, G marks to grade, X marks to reject, Space or Esc closes.
 */
export function QuickLook({ album, photos, index, onIndex, marks, onMark, onClose }: Props) {
  const photo = photos[index];
  const [view, setView] = useState<View>(FIT);
  const path = photo ? originalPath(album, photo) : null;
  const images = useImages({ photo: path }, view.zoom !== "fit");

  // Neighbours load ahead, so stepping through a burst is instant.
  useEffect(() => {
    const near = [photos[index + 1], photos[index - 1], photos[index + 2]];
    prefetch(near.map((p) => (p ? originalPath(album, p) : null)));
  }, [album, photos, index]);

  useEffect(() => setView(FIT), [index]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !photo) return;
      const key = e.key.toLowerCase();
      if (key === " " || key === "escape") {
        e.preventDefault();
        if (key === "escape" && view.zoom !== "fit") setView(FIT);
        else onClose();
      } else if (key === "arrowright" || key === "arrowdown") {
        e.preventDefault();
        if (index < photos.length - 1) onIndex(index + 1);
      } else if (key === "arrowleft" || key === "arrowup") {
        e.preventDefault();
        if (index > 0) onIndex(index - 1);
      } else if (key === "g" || key === "x") {
        const mark: Mark = key === "g" ? "grade" : "reject";
        onMark(photo.id, marks[photo.id] === mark ? null : mark);
      } else if (key === "u") {
        onMark(photo.id, null);
      } else if (key === "z") {
        setView((v) => (v.zoom === "fit" ? { zoom: 1, cx: 0.5, cy: 0.5 } : FIT));
      }
    };
    const up = (e: KeyboardEvent) => e.key === " " && e.preventDefault();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [photo, photos.length, index, onIndex, onMark, marks, onClose, view.zoom]);

  if (!photo) return null;
  const mark = marks[photo.id];

  return (
    <div className={styles.look} role="dialog" aria-modal="true" aria-label={`Quick look: ${photo.id}`}>
      <header className={`titlebar ${styles.top}`} data-tauri-drag-region>
        <span className={styles.title}>
          <strong>{photo.id}</strong>
          <span className={styles.count}>
            {index + 1} of {photos.length} · {photo.kind}
          </span>
        </span>
        <span className={styles.spacer} data-tauri-drag-region />
        <div className={styles.marks} role="group" aria-label="Mark">
          <button type="button" aria-pressed={mark === "grade"} className={styles.grade} onClick={() => onMark(photo.id, mark === "grade" ? null : "grade")} title="Mark to grade (G)">
            Grade <kbd>G</kbd>
          </button>
          <button type="button" aria-pressed={mark === "reject"} className={styles.reject} onClick={() => onMark(photo.id, mark === "reject" ? null : "reject")} title="Mark to reject (X)">
            Reject <kbd>X</kbd>
          </button>
        </div>
        <button type="button" className="btn" onClick={onClose} title="Close (Space or Esc)">
          Close
        </button>
      </header>
      <div className={`${styles.stage} ${mark === "reject" ? styles.rejected : ""}`}>
        <Viewer layers={[{ key: "photo", preview: images.photo?.preview, full: images.photo?.full }]} active="photo" view={view} onView={setView} />
        {index > 0 && (
          <button type="button" className={`${styles.step} ${styles.prev}`} onClick={() => onIndex(index - 1)} aria-label="Previous photo">
            ‹
          </button>
        )}
        {index < photos.length - 1 && (
          <button type="button" className={`${styles.step} ${styles.next}`} onClick={() => onIndex(index + 1)} aria-label="Next photo">
            ›
          </button>
        )}
        {mark && <span className={`${styles.badge} ${mark === "grade" ? styles.grade : styles.reject}`}>{mark === "grade" ? "To grade" : "To reject"}</span>}
        <span className={styles.hint}>← → move · G grade · X reject · Z zoom · Space close</span>
      </div>
    </div>
  );
}
