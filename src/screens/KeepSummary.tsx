import { useEffect, useMemo, useState } from "react";
import {
  describeKeep,
  discardGrading,
  imageUrl,
  keepVersions,
  originalPath,
  getSettings,
  saveSettings,
  sortVersions,
  stageOf,
  versionPath,
  VERSION_LABELS,
  type Album,
  type KeepSettings,
  type Photo,
  type Settings,
} from "../lib/api";
import { limiter } from "../lib/limit";
import { KeepOptions } from "./KeepSettings";
import styles from "./KeepSummary.module.css";

const queue = limiter(4);
const thumbs = new Map<string, Promise<string>>();
function thumb(path: string) {
  let p = thumbs.get(path);
  if (!p) {
    p = queue(() => imageUrl(path, "thumb"));
    p.catch(() => thumbs.delete(path));
    thumbs.set(path, p);
  }
  return p;
}

function Thumb({ path, label, onRemove }: { path: string | null; label: string; onRemove?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (path) void thumb(path).then((u) => alive && setUrl(u), () => undefined);
    return () => {
      alive = false;
    };
  }, [path]);
  return (
    <figure className={styles.thumb}>
      <span className={styles.thumbImage}>{url && <img src={url} alt="" draggable={false} />}</span>
      <figcaption>
        {label}
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label={`Untick ${label}`} title="Untick">
            ×
          </button>
        )}
      </figcaption>
    </figure>
  );
}

type RowState = { status: "waiting" | "working" | "done" | "failed"; error?: string };

interface Props {
  album: Album;
  photos: Photo[];
  /** Versions ticked to keep, by photo. */
  picks: Record<string, string[]>;
  onSetPicks: (photoId: string, versions: string[]) => void;
  onClearPicks: (photoIds: string[]) => void;
  settings: Settings | null;
  onSettings: (s: Settings) => void;
  /** Go back to the review at this photo. */
  onOpenPhoto?: (photoId: string) => void;
  /** Files changed on disk: the album should be read again. */
  onChanged: () => void;
  onClose: () => void;
  /** Everything was kept: leave the review too. */
  onFinished: () => void;
}

const label = (v: string) => VERSION_LABELS[v] ?? v;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Everything ticked in an album, in one place: check it, choose where it
 * goes, decide what happens to the photos with nothing ticked, and keep it
 * all with one button.
 */
export function KeepSummary({ album, photos, picks, onSetPicks, onClearPicks, settings, onSettings, onOpenPhoto, onChanged, onClose, onFinished }: Props) {
  // Only photos still to review: once a version is kept, the photo is done and leaves this screen.
  const graded = useMemo(() => photos.filter((p) => stageOf(p) === "toReview"), [photos]);
  // Once keeping starts, the list is frozen so it still shows what was kept.
  const [frozen, setFrozen] = useState<{ rows: Photo[]; picks: Record<string, string[]> } | null>(null);
  // Ticks on a finished photo (keeping one more version) count too.
  const live = photos.filter((p) => stageOf(p) !== "toGrade" && (picks[p.id]?.length ?? 0) > 0);
  const rows = frozen?.rows ?? live;
  if (frozen) picks = frozen.picks;
  // Photos to review with nothing ticked.
  const untouched = graded.filter((p) => !picks[p.id]?.length);
  const [keep, setKeep] = useState<KeepSettings>(settings?.keep ?? { mode: "beside", folder: null, moveRaw: false, removeWork: false });
  const [rest, setRest] = useState<"leave" | "discard">("leave");
  const [states, setStates] = useState<Record<string, RowState>>({});
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState<{ kept: number; photos: number; failed: number; discarded: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const versionCount = rows.reduce((n, p) => n + picks[p.id].length, 0);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || running) return;
      e.stopPropagation();
      if (finished) onFinished();
      else onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose, onFinished, running, finished]);

  // Quick picks for the photos with nothing ticked, such as "Tick Natural on all 6".
  const quick = useMemo(() => {
    const names = new Set(untouched.flatMap((p) => p.job!.versions.map((v) => v.name)));
    return Object.keys(VERSION_LABELS).filter((n) => names.has(n));
  }, [untouched]);

  const keepAll = async () => {
    setFrozen({ rows, picks });
    setRunning(true);
    setError(null);
    try {
      const saved = await saveSettings({ ...(settings ?? (await getSettings())), keep });
      onSettings(saved);
    } catch (e) {
      setError(String(e));
      setFrozen(null);
      setRunning(false);
      return;
    }
    const done: string[] = [];
    let failed = 0;
    let kept = 0;
    for (const p of rows) {
      setStates((s) => ({ ...s, [p.id]: { status: "working" } }));
      try {
        const order = sortVersions(p.job!.versions).map((v) => v.name);
        const chosen = order.filter((n) => picks[p.id].includes(n));
        await keepVersions(album.id, p, chosen);
        done.push(p.id);
        kept += chosen.length;
        setStates((s) => ({ ...s, [p.id]: { status: "done" } }));
      } catch (e) {
        failed++;
        setStates((s) => ({ ...s, [p.id]: { status: "failed", error: String(e) } }));
      }
    }
    let discarded = 0;
    if (rest === "discard") {
      for (const p of untouched) {
        try {
          await discardGrading(album.id, p.id);
          discarded++;
        } catch {
          failed++;
        }
      }
    }
    onClearPicks(done);
    onChanged();
    setFinished({ kept, photos: done.length, failed, discarded });
    setRunning(false);
  };

  const progress = Object.values(states).filter((s) => s.status === "done" || s.status === "failed").length;

  return (
    <div className={styles.screen} role="dialog" aria-modal="true" aria-labelledby="summary-title">
      <header className={`titlebar ${styles.top}`} data-tauri-drag-region>
        <button type="button" className={`btn ${styles.back}`} onClick={finished ? onFinished : onClose} disabled={running}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          {finished ? "Done" : "Back to review"}
        </button>
        <h1 id="summary-title" className={styles.heading}>
          {finished ? "Kept" : rows.length > 0 ? `Keep ${plural(versionCount, "version")} from ${plural(rows.length, "photo")}` : "Nothing ticked yet"}
        </h1>
      </header>

      <div className={styles.body}>
        <main className={styles.list}>
          {rows.length === 0 && !finished && (
            <p className={styles.empty}>Tick versions in the review with Space, or tick one version for every photo below.</p>
          )}
          {rows.map((p) => {
            const versions = sortVersions(p.job!.versions).filter((v) => picks[p.id].includes(v.name));
            const st = states[p.id];
            return (
              <section key={p.id} className={styles.row}>
                <div className={styles.rowHead}>
                  <button type="button" className={styles.name} onClick={() => onOpenPhoto?.(p.id)} disabled={!onOpenPhoto || running} title="Open in the review">
                    {p.id}
                  </button>
                  <span className={styles.rowSub}>{p.job!.photoType}</span>
                  <span className={styles.rowState}>
                    {st?.status === "working" && <span className="pill pill-running">Keeping…</span>}
                    {st?.status === "done" && <span className="pill pill-ready">Kept</span>}
                    {st?.status === "failed" && (
                      <span className="pill pill-missing" title={st.error}>
                        Failed
                      </span>
                    )}
                  </span>
                </div>
                <div className={styles.thumbs}>
                  <Thumb path={originalPath(album, p)} label="Original" />
                  <span className={styles.arrow} aria-hidden="true">
                    →
                  </span>
                  {versions.map((v) => (
                    <Thumb
                      key={v.name}
                      path={versionPath(album, p, v)}
                      label={label(v.name)}
                      onRemove={running || finished ? undefined : () => onSetPicks(p.id, picks[p.id].filter((n) => n !== v.name))}
                    />
                  ))}
                </div>
                {st?.status === "failed" && <p className={styles.rowError}>{st.error}</p>}
              </section>
            );
          })}

          {untouched.length > 0 && !finished && (
            <section className={styles.rest}>
              <h2>{plural(untouched.length, "photo")} to review with nothing ticked</h2>
              <p className={styles.names}>{untouched.map((p) => p.id).join(", ")}</p>
              {quick.length > 0 && (
                <div className={styles.quick}>
                  {quick.map((n) => {
                    const fits = untouched.filter((p) => p.job!.versions.some((v) => v.name === n));
                    return (
                      <button key={n} type="button" className="btn" disabled={running} onClick={() => fits.forEach((p) => onSetPicks(p.id, [n]))}>
                        Tick {label(n)} on {fits.length === untouched.length ? `all ${untouched.length}` : plural(fits.length, "photo")}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </main>

        <aside className={styles.side}>
          {finished ? (
            <div className={styles.result}>
              <h2>
                Kept {plural(finished.kept, "version")} from {plural(finished.photos, "photo")}
              </h2>
              <p>{describeKeep(keep)}.</p>
              {finished.discarded > 0 && <p>Discarded the versions of {plural(finished.discarded, "photo")}.</p>}
              {finished.failed > 0 && <p className={styles.error}>{plural(finished.failed, "photo")} could not be finished. Their ticks are still there to try again.</p>}
              <button type="button" className="btn btn-primary" onClick={onFinished}>
                Done
              </button>
            </div>
          ) : (
            <>
              <KeepOptions keep={keep} onChange={setKeep} />
              {untouched.length > 0 && (
                <fieldset className={styles.group}>
                  <legend className={styles.groupLabel}>Photos with nothing ticked</legend>
                  <label className={styles.choice}>
                    <input type="radio" name="rest" checked={rest === "leave"} onChange={() => setRest("leave")} />
                    Leave them graded, to decide later
                  </label>
                  <label className={styles.choice}>
                    <input type="radio" name="rest" checked={rest === "discard"} onChange={() => setRest("discard")} />
                    Discard their versions (originals stay)
                  </label>
                </fieldset>
              )}
              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}
              <button type="button" className={`btn btn-primary ${styles.go}`} disabled={running || (rows.length === 0 && rest === "leave")} onClick={() => void keepAll()}>
                {running
                  ? `Keeping ${Math.min(progress + 1, rows.length)} of ${rows.length}…`
                  : rows.length > 0
                    ? `Keep ${plural(versionCount, "version")}`
                    : `Discard ${plural(untouched.length, "photo")}`}
              </button>
              <p className={styles.note}>The settings you choose here are saved for next time.</p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
