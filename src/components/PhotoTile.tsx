import { memo, useEffect, useRef, useState } from "react";
import { thumbnailUrl, type JobStatus, type Photo, type Stage } from "../lib/api";
import type { Mark } from "../lib/useMarks";
import { limiter } from "../lib/limit";
import styles from "./PhotoTile.module.css";

// Thumbnails are made in the Rust core; four at a time keeps the UI responsive.
const queue = limiter(4);

/** Stand-in tones for the browser preview, where there are no real thumbnails. */
const PREVIEW_TONES = [
  "linear-gradient(165deg,#3a4c5e,#7d8a92 45%,#c8956a)",
  "linear-gradient(180deg,#1d2633,#334a63 50%,#d39a5c)",
  "linear-gradient(140deg,#5d4a3a,#a8765a 50%,#e3c7a4)",
  "linear-gradient(200deg,#2e3d4c,#57707f 55%,#b07a4e)",
  "linear-gradient(120deg,#6b6f72,#a3a7a8 50%,#d6c9b4)",
];

interface Props {
  photo: Photo;
  index: number;
  selected?: boolean;
  onToggle?: (index: number, event: React.MouseEvent) => void;
  /** A culling mark: to grade or to reject. */
  mark?: Mark;
  /** The keyboard outline is on this photo. */
  cursor?: boolean;
  /** Where the photo is in the album's workflow. */
  stage?: Stage;
  /** How many versions are ticked to keep. */
  ticked?: number;
  /** Opens a graded photo in the review view (double-click or Enter). */
  onOpen?: () => void;
  /** A status from the live grading queue, newer than the photo's job.json. */
  live?: { status: JobStatus; error: string | null };
}

const PILL: Partial<Record<JobStatus, { label: string; className: string }>> = {
  queued: { label: "Queued", className: "pill-optional" },
  running: { label: "Grading…", className: "pill-running" },
  done: { label: "Graded", className: "pill-ready" },
  failed: { label: "Failed", className: "pill-missing" },
};

export const PhotoTile = memo(function PhotoTile({ photo, index, selected = false, onToggle, onOpen, live, stage, ticked = 0, mark, cursor = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  // Load the thumbnail only once the tile scrolls near the viewport.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        queue(() => (cancelled ? Promise.resolve(null) : thumbnailUrl(photo)))
          .then((u) => !cancelled && setUrl(u))
          .catch(() => !cancelled && setFailed(true));
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [photo]);

  const status = live?.status ?? photo.job?.status;
  const error = live?.error ?? photo.job?.error;
  const busy = status === "queued" || status === "running" || status === "failed";
  const kept = (photo.job?.kept.length ?? 0) > 0;
  const pill = busy
    ? PILL[status!]
    : stage === "toReview"
      ? ticked > 0
        ? { label: `${ticked} ticked`, className: "pill-warning" }
        : { label: "To review", className: "pill-running" }
      : stage === "graded"
        ? { label: "Graded", className: "pill-ready" }
        : undefined;
  const canOpen = onOpen && !busy;

  return (
    <div className={styles.tile} ref={ref}>
      <button
        type="button"
        className={`${styles.frame} ${selected ? styles.selected : ""} ${cursor ? styles.cursor : ""} ${mark === "reject" ? styles.rejected : ""}`}
        style={url ? undefined : { background: failed ? undefined : PREVIEW_TONES[index % PREVIEW_TONES.length] }}
        aria-pressed={onToggle ? selected : undefined}
        aria-label={`${photo.id}, ${photo.kind}`}
        onClick={onToggle ? (e) => onToggle(index, e) : undefined}
        onDoubleClick={canOpen ? onOpen : undefined}
        title={canOpen ? (stage === "toGrade" ? "Double-click to look closer" : "Double-click to review") : undefined}
      >
        {url && <img src={url} alt="" draggable={false} />}
        {failed && <span className={styles.noPreview}>No preview</span>}
        {mark && <span className={`${styles.mark} ${mark === "grade" ? styles.markGrade : styles.markReject}`}>{mark === "grade" ? "To grade" : "To reject"}</span>}
        {pill && (
          <span className={`pill ${pill.className} ${styles.status}`} title={status === "failed" && error ? error : kept ? `Kept: ${photo.job!.kept.map((k) => k.version).join(", ")}` : undefined}>
            {pill.label}
          </span>
        )}
        {onToggle && (
          <span className={`${styles.check} ${selected ? styles.checkOn : ""}`} aria-hidden="true">
            {selected && (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        )}
      </button>
      <div className={styles.caption}>
        <span>{photo.id}</span>
        <span className={styles.kind}>{photo.kind}</span>
      </div>
    </div>
  );
});
