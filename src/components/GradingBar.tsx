import type { GradingProgress } from "../lib/api";
import styles from "./GradingBar.module.css";

/** The strip under the album header while photos are being graded. */
export function GradingBar({ progress, onCancel }: { progress: GradingProgress; onCancel: () => void }) {
  const { done, total, photoId, step } = progress;
  const current = Math.min(done + 1, total);
  const pct = total ? Math.round(((done + (photoId ? 0.5 : 0)) / total) * 100) : 0;
  return (
    <div className={styles.bar} role="status" aria-live="polite">
      <span className={styles.count}>
        Grading {current} of {total}
      </span>
      <div className={styles.track} aria-hidden="true">
        <div className={styles.fill} style={{ width: `${pct}%` }} />
      </div>
      <span className={styles.step}>
        {photoId}
        {step && ` · ${step}`}
      </span>
      <button type="button" className={styles.cancel} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
