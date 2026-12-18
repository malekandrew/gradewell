import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  describeKeep,
  discardGrading,
  inApp,
  keepVersions,
  originalPath,
  sortVersions,
  versionPath,
  VERSION_LABELS,
  type Album,
  type Job,
  type Photo,
  type Settings,
} from "../lib/api";
import { prefetch, useImages } from "../lib/useImages";
import { FIT, Viewer, type Layer, type View } from "../components/Viewer";
import { KeepSettings } from "./KeepSettings";
import styles from "./Review.module.css";

type Mode = "single" | "split" | "side" | "grid";
type Backdrop = "dark" | "grey" | "light";

const ORIGINAL = "original";
const PREFS = "gradewell.review";

interface Prefs {
  mode: Mode;
  info: boolean;
  backdrop: Backdrop;
}

function loadPrefs(): Prefs {
  try {
    return { mode: "single", info: true, backdrop: "dark", ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") };
  } catch {
    return { mode: "single", info: true, backdrop: "dark" };
  }
}

interface Props {
  album: Album;
  photos: Photo[];
  startId: string;
  settings: Settings | null;
  onSettings: (s: Settings) => void;
  /** Files changed on disk: the album should be read again. */
  onChanged: () => void;
  onClose: () => void;
}

const isGraded = (p: Photo) => p.job?.status === "done" && p.job.versions.length > 0;

/** The large review view: compare a photo's versions with the original and keep the ones you like. */
export function Review({ album, photos, startId, settings, onSettings, onChanged, onClose }: Props) {
  // Jobs changed here (kept or discarded) before the album is read again.
  const [overrides, setOverrides] = useState<Record<string, Job | null>>({});
  const graded = useMemo(
    () =>
      photos
        .map((p) => (p.id in overrides ? { ...p, job: overrides[p.id] } : p))
        .filter(isGraded),
    [photos, overrides],
  );
  const [currentId, setCurrentId] = useState(startId);
  const index = Math.max(0, graded.findIndex((p) => p.id === currentId));
  const photo: Photo | undefined = graded[index];
  const job = photo?.job ?? null;
  const versions = useMemo(() => (job ? sortVersions(job.versions) : []), [job]);

  const [prefs, setPrefs] = useState(loadPrefs);
  useEffect(() => localStorage.setItem(PREFS, JSON.stringify(prefs)), [prefs]);
  const { mode, info, backdrop } = prefs;
  const setMode = (m: Mode) => setPrefs((p) => ({ ...p, mode: p.mode === m && m !== "single" ? "single" : m }));

  // The version on show stays the same from photo to photo, so one look can be compared across a set.
  const [shown, setShown] = useState<string>("natural");
  const [compareWith, setCompareWith] = useState<string>(ORIGINAL);
  const [peek, setPeek] = useState(false);
  const [view, setView] = useState<View>(FIT);
  const [split, setSplit] = useState(0.5);
  const [picks, setPicks] = useState<Record<string, Set<string>>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [editingKeep, setEditingKeep] = useState(false);
  const [help, setHelp] = useState(false);

  const keys = useMemo(() => [ORIGINAL, ...versions.map((v) => v.name)], [versions]);
  const current = keys.includes(shown) ? shown : (keys[1] ?? ORIGINAL);
  const visible = peek ? ORIGINAL : current;
  const left = keys.includes(compareWith) && compareWith !== current ? compareWith : current === ORIGINAL ? (keys[1] ?? ORIGINAL) : ORIGINAL;

  const paths = useMemo(() => {
    const out: Record<string, string | null> = {};
    if (!photo) return out;
    out[ORIGINAL] = originalPath(album, photo);
    for (const v of versions) out[v.name] = versionPath(album, photo, v);
    return out;
  }, [album, photo, versions]);
  const images = useImages(paths, view.zoom !== "fit");
  const layers: Layer[] = keys.map((k) => ({ key: k, preview: images[k]?.preview, full: images[k]?.full }));

  // Load the photos either side, so stepping through a set is instant.
  useEffect(() => {
    for (const p of [graded[index + 1], graded[index - 1]]) {
      if (!p?.job) continue;
      prefetch([originalPath(album, p), ...p.job.versions.map((v) => versionPath(album, p, v))]);
    }
  }, [album, graded, index]);

  // A new photo starts at fit size.
  useEffect(() => setView(FIT), [currentId]);

  const kept = useMemo(() => new Set(job?.kept.map((k) => k.version) ?? []), [job]);
  const picked = (photo && picks[photo.id]) || new Set<string>();
  const available = (name: string) => paths[name] !== null && paths[name] !== undefined;

  const togglePick = useCallback(
    (name: string) => {
      if (!photo || name === ORIGINAL || kept.has(name) || !available(name)) return;
      setPicks((all) => {
        const next = new Set(all[photo.id] ?? []);
        if (next.has(name)) next.delete(name);
        else next.add(name);
        return { ...all, [photo.id]: next };
      });
    },
    // `available` reads `paths`, which follows the photo.
    [photo, kept, paths],
  );

  const go = useCallback(
    (step: number) => {
      const next = graded[index + step];
      if (next) setCurrentId(next.id);
    },
    [graded, index],
  );

  const doKeep = useCallback(async () => {
    if (!photo || picked.size === 0 || busy) return;
    const chosen = versions.map((v) => v.name).filter((n) => picked.has(n));
    setBusy(true);
    setNotice(null);
    try {
      const updated = await keepVersions(album.id, photo, chosen);
      setOverrides((o) => ({ ...o, [photo.id]: updated }));
      setPicks((all) => ({ ...all, [photo.id]: new Set() }));
      const names = chosen.map((n) => VERSION_LABELS[n] ?? n).join(" and ");
      setNotice({ text: `Kept ${names}. ${settings ? describeKeep(settings.keep) : ""}.` });
      onChanged();
    } catch (e) {
      setNotice({ text: String(e), bad: true });
    } finally {
      setBusy(false);
    }
  }, [photo, picked, busy, versions, album.id, settings, onChanged]);

  const doDiscard = useCallback(async () => {
    if (!photo || busy) return;
    const message = `Throw away the graded versions of ${photo.id}? The original and any versions you kept stay.`;
    if (inApp) {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      if (!(await ask(message, { title: "Discard versions", kind: "warning", okLabel: "Discard", cancelLabel: "Cancel" }))) return;
    } else if (!window.confirm(message)) return;
    setBusy(true);
    try {
      await discardGrading(album.id, photo.id);
      const next = graded[index + 1] ?? graded[index - 1];
      setOverrides((o) => ({ ...o, [photo.id]: null }));
      setNotice({ text: `Discarded the versions of ${photo.id}.` });
      onChanged();
      if (next) setCurrentId(next.id);
      else onClose();
    } catch (e) {
      setNotice({ text: String(e), bad: true });
    } finally {
      setBusy(false);
    }
  }, [photo, busy, album.id, graded, index, onChanged, onClose]);

  // Keyboard: the review view is driven from the keyboard as much as the mouse.
  useEffect(() => {
    if (editingKeep) return;
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && e.key === "Backspace") {
          e.preventDefault();
          void doDiscard();
        }
        return;
      }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= keys.length) {
        e.preventDefault();
        if (mode === "grid") setPrefs((p) => ({ ...p, mode: "single" }));
        setShown(keys[n - 1]);
        return;
      }
      switch (e.key) {
        case " ":
          e.preventDefault();
          setPeek(true);
          break;
        case "ArrowRight":
          e.preventDefault();
          go(1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          go(-1);
          break;
        case "ArrowDown":
        case "ArrowUp": {
          e.preventDefault();
          const i = keys.indexOf(current) + (e.key === "ArrowDown" ? 1 : -1);
          setShown(keys[(i + keys.length) % keys.length]);
          break;
        }
        case "z":
        case "Z":
          setView((v) => (v.zoom === "fit" ? { zoom: 1, cx: 0.5, cy: 0.5 } : FIT));
          break;
        case "g":
        case "G":
          setMode("grid");
          break;
        case "c":
        case "C":
          setMode("side");
          break;
        case "s":
        case "S":
          setMode("split");
          break;
        case "i":
        case "I":
          setPrefs((p) => ({ ...p, info: !p.info }));
          break;
        case "b":
        case "B":
          setPrefs((p) => ({ ...p, backdrop: p.backdrop === "dark" ? "grey" : p.backdrop === "grey" ? "light" : "dark" }));
          break;
        case "k":
        case "K":
          togglePick(current);
          break;
        case "Enter":
          e.preventDefault();
          void doKeep();
          break;
        case "?":
          setHelp((h) => !h);
          break;
        case "Escape":
          if (help) setHelp(false);
          else if (view.zoom !== "fit") setView(FIT);
          else if (mode !== "single") setPrefs((p) => ({ ...p, mode: "single" }));
          else onClose();
          break;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== " ") return;
      // Keep Space from also pressing a focused button.
      e.preventDefault();
      setPeek(false);
    };
    const blur = () => setPeek(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [editingKeep, keys, mode, current, go, togglePick, doKeep, doDiscard, help, view.zoom, onClose]);

  // The notice fades after a while.
  const noticeTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(noticeTimer.current);
    if (notice && !notice.bad) noticeTimer.current = window.setTimeout(() => setNotice(null), 6000);
  }, [notice]);

  if (!photo || !job) {
    return (
      <div className={styles.review}>
        <div className={`titlebar ${styles.top}`} data-tauri-drag-region>
          <button type="button" className="btn" onClick={onClose}>
            Back to album
          </button>
        </div>
        <p className={styles.empty}>No graded photos to review in this album.</p>
      </div>
    );
  }

  const label = (k: string) => (k === ORIGINAL ? "Original" : (VERSION_LABELS[k] ?? k));
  const zoomLabel = view.zoom === "fit" ? "Fit" : `${Math.round(view.zoom * 100)}%`;

  return (
    <div className={`${styles.review} ${styles[backdrop]}`}>
      <header className={`titlebar ${styles.top}`} data-tauri-drag-region>
        <button type="button" className={`btn ${styles.back}`} onClick={onClose} title="Back to the album (Esc)">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          {album.name}
        </button>
        <div className={styles.nav}>
          <button type="button" className={styles.icon} onClick={() => go(-1)} disabled={index === 0} aria-label="Previous photo" title="Previous photo (←)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <span className={styles.title}>
            <strong>{photo.id}</strong>
            <span className={styles.count}>
              {index + 1} of {graded.length} graded
            </span>
          </span>
          <button type="button" className={styles.icon} onClick={() => go(1)} disabled={index === graded.length - 1} aria-label="Next photo" title="Next photo (→)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
        <span className={styles.spacer} data-tauri-drag-region />
        <div className={styles.segment} role="group" aria-label="Layout">
          {(
            [
              ["single", "Single", "One version at a time"],
              ["split", "Split", "Drag the divider between two versions (S)"],
              ["side", "Side by side", "Two versions next to each other, zoomed together (C)"],
              ["grid", "All", "Every version at once (G)"],
            ] as const
          ).map(([m, text, tip]) => (
            <button key={m} type="button" aria-pressed={mode === m} title={tip} onClick={() => setPrefs((p) => ({ ...p, mode: m }))}>
              {text}
            </button>
          ))}
        </div>
        {mode !== "grid" && (
          <div className={styles.segment} role="group" aria-label="Zoom">
            {(["fit", 1, 2] as const).map((z) => (
              <button
                key={z}
                type="button"
                aria-pressed={view.zoom === z}
                title={z === "fit" ? "Fit the window (Z)" : `${z * 100}%: one photo pixel per ${z === 1 ? "screen pixel" : "half screen pixel"} (Z)`}
                onClick={() => setView(z === "fit" ? FIT : { zoom: z, cx: view.cx, cy: view.cy })}
              >
                {z === "fit" ? "Fit" : `${z * 100}%`}
              </button>
            ))}
          </div>
        )}
        <div className={styles.segment} role="group" aria-label="Background">
          {(["dark", "grey", "light"] as const).map((b) => (
            <button key={b} type="button" aria-pressed={backdrop === b} title={`${b[0].toUpperCase() + b.slice(1)} background (B)`} onClick={() => setPrefs((p) => ({ ...p, backdrop: b }))}>
              <span className={`${styles.swatch} ${styles[`swatch_${b}`]}`} aria-hidden="true" />
              <span className="sr-only">{b} background</span>
            </button>
          ))}
        </div>
        <button type="button" className={styles.icon} aria-pressed={info} onClick={() => setPrefs((p) => ({ ...p, info: !p.info }))} aria-label="Claude's notes" title="Claude's notes (I)">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7.5v.5" />
          </svg>
        </button>
        <button type="button" className={styles.icon} onClick={() => setHelp((h) => !h)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          ?
        </button>
      </header>

      <div className={styles.body}>
        <div className={styles.stageWrap}>
          {mode === "grid" ? (
            <div className={styles.grid} data-count={keys.length}>
              {keys.map((k) => (
                <div key={k} className={`${styles.cell} ${k === current ? styles.cellOn : ""}`}>
                  <button
                    type="button"
                    className={styles.cellImage}
                    onClick={() => {
                      setShown(k);
                      setPrefs((p) => ({ ...p, mode: "single" }));
                    }}
                    title={`Show ${label(k)} large`}
                  >
                    {images[k]?.preview ? <img src={images[k].preview} alt={label(k)} draggable={false} /> : <span className={styles.missing}>{available(k) || k === ORIGINAL ? "Loading…" : "Removed"}</span>}
                  </button>
                  <div className={styles.cellBar}>
                    <span>{label(k)}</span>
                    {k !== ORIGINAL && <KeepBox name={k} picked={picked.has(k)} kept={kept.has(k)} disabled={!available(k)} onToggle={togglePick} />}
                  </div>
                </div>
              ))}
            </div>
          ) : mode === "side" ? (
            <div className={styles.sides}>
              <div className={styles.stage}>
                <Viewer layers={layers} active={peek ? ORIGINAL : left} view={view} onView={setView} label={label(peek ? ORIGINAL : left)} />
                <CompareSelect keys={keys} value={left} label={label} onChange={setCompareWith} />
              </div>
              <div className={styles.stage}>
                <Viewer layers={layers} active={visible} view={view} onView={setView} label={label(visible)} />
              </div>
            </div>
          ) : mode === "split" ? (
            <div className={styles.stage}>
              <Viewer layers={layers} active={visible} view={view} onView={setView} />
              <Viewer layers={layers} active={peek ? ORIGINAL : left} view={view} onView={setView} clip={split} passive />
              <SplitHandle at={split} onChange={setSplit} />
              <span className={`${styles.splitLabel} ${styles.splitLeft}`}>{label(peek ? ORIGINAL : left)}</span>
              <span className={`${styles.splitLabel} ${styles.splitRight}`}>{label(visible)}</span>
              <CompareSelect keys={keys} value={left} label={label} onChange={setCompareWith} />
            </div>
          ) : (
            <div className={styles.stage}>
              <Viewer layers={layers} active={visible} view={view} onView={setView} label={label(visible)} />
            </div>
          )}
          {mode !== "grid" && (
            <span className={styles.zoomBadge}>
              {zoomLabel}
              {view.zoom === "fit" ? " · click to zoom" : " · drag to move"}
              {current !== ORIGINAL && " · hold Space for the original"}
            </span>
          )}
          {notice && (
            <div className={`${styles.notice} ${notice.bad ? styles.noticeBad : ""}`} role="status">
              {notice.text}
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
                ×
              </button>
            </div>
          )}
        </div>

        {info && (
          <aside className={styles.info} aria-label="Claude's notes">
            <h2>Claude’s notes</h2>
            {job.photoType && <p className={styles.type}>{job.photoType}</p>}
            {job.diagnosis && (
              <section>
                <h3>What Claude saw</h3>
                <p>{job.diagnosis}</p>
              </section>
            )}
            {versions.map((v) => (
              <section key={v.name} className={v.name === current ? styles.infoOn : undefined}>
                <h3>
                  <button type="button" onClick={() => setShown(v.name)}>
                    {label(v.name)}
                  </button>
                  {kept.has(v.name) && <span className="pill pill-ready">Kept</span>}
                </h3>
                {v.summary && <p>{v.summary}</p>}
                {v.changes.length > 0 && (
                  <ul>
                    {v.changes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                )}
                {v.review && <p className={styles.check}>Check: {v.review}</p>}
              </section>
            ))}
            {job.notes && (
              <section>
                <h3>Notes</h3>
                <p className={styles.notes}>{job.notes}</p>
              </section>
            )}
            {job.kept.length > 0 && (
              <section>
                <h3>Kept files</h3>
                <ul className={styles.paths}>
                  {job.kept.map((k) => (
                    <li key={k.version + k.path}>
                      {label(k.version)}: <code>{k.path}</code>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}
      </div>

      <footer className={styles.bottom}>
        <button type="button" className={`btn ${styles.discard}`} onClick={() => void doDiscard()} disabled={busy} title="Throw away this photo's versions (⌘⌫)">
          Discard
        </button>
        <div className={styles.strip} role="group" aria-label="Versions">
          {keys.map((k, i) => (
            <div key={k} className={`${styles.chip} ${k === current ? styles.chipOn : ""}`}>
              <button type="button" className={styles.chipMain} aria-pressed={k === current} onClick={() => setShown(k)} title={`Show ${label(k)} (${i + 1})`}>
                <span className={styles.thumb}>{images[k]?.preview && <img src={images[k].preview} alt="" draggable={false} />}</span>
                <span className={styles.chipText}>
                  <span>{label(k)}</span>
                  <kbd>{i + 1}</kbd>
                </span>
              </button>
              {k !== ORIGINAL && <KeepBox name={k} picked={picked.has(k)} kept={kept.has(k)} disabled={!available(k)} onToggle={togglePick} />}
            </div>
          ))}
        </div>
        <div className={styles.keep}>
          <button type="button" className="btn btn-primary" disabled={picked.size === 0 || busy} onClick={() => void doKeep()} title="Keep the ticked versions (Enter)">
            {picked.size === 0 ? "Keep" : `Keep ${picked.size} ${picked.size === 1 ? "version" : "versions"}`}
          </button>
          <button type="button" className={styles.keepHow} onClick={() => setEditingKeep(true)} title="Change what Keep does">
            {settings ? describeKeep(settings.keep) : "Keep options"}
            <span aria-hidden="true"> · Change</span>
          </button>
        </div>
      </footer>

      {help && <Shortcuts onClose={() => setHelp(false)} />}
      {editingKeep && settings && <KeepSettings settings={settings} onSaved={onSettings} onClose={() => setEditingKeep(false)} />}
    </div>
  );
}

function KeepBox({ name, picked, kept, disabled, onToggle }: { name: string; picked: boolean; kept: boolean; disabled: boolean; onToggle: (n: string) => void }) {
  const on = picked || kept;
  return (
    <button
      type="button"
      className={`${styles.keepBox} ${on ? styles.keepOn : ""} ${kept ? styles.keptDone : ""}`}
      aria-pressed={on}
      disabled={kept || disabled}
      onClick={() => onToggle(name)}
      title={kept ? "Already kept" : disabled ? "Work files were removed" : "Tick to keep (K)"}
    >
      {on && (
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      <span>{kept ? "Kept" : "Keep"}</span>
    </button>
  );
}

function CompareSelect({ keys, value, label, onChange }: { keys: string[]; value: string; label: (k: string) => string; onChange: (k: string) => void }) {
  return (
    <label className={styles.compare}>
      <span>Compare with</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {keys.map((k) => (
          <option key={k} value={k}>
            {label(k)}
          </option>
        ))}
      </select>
    </label>
  );
}

function SplitHandle({ at, onChange }: { at: number; onChange: (n: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const box = ref.current?.parentElement?.getBoundingClientRect();
    if (!box || !(e.buttons & 1)) return;
    onChange(Math.min(0.98, Math.max(0.02, (e.clientX - box.left) / box.width)));
  };
  return (
    <div
      ref={ref}
      className={styles.split}
      style={{ left: `${at * 100}%` }}
      role="slider"
      aria-label="Split position"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(at * 100)}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        e.stopPropagation();
      }}
      onPointerMove={move}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.stopPropagation();
          e.preventDefault();
          onChange(Math.min(0.98, Math.max(0.02, at + (e.key === "ArrowLeft" ? -0.05 : 0.05))));
        }
      }}
    >
      <span className={styles.splitGrip} aria-hidden="true" />
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ["1 – 5", "Show a version, numbered as in the strip below"],
  ["↑ ↓", "Previous or next version"],
  ["Hold Space", "Show the original while held"],
  ["← →", "Previous or next photo"],
  ["Z or click", "Zoom to 100% and back to fit"],
  ["Drag, scroll", "Move around a zoomed photo"],
  ["S", "Split view with a divider"],
  ["C", "Side by side, zoomed together"],
  ["G", "All versions at once"],
  ["K", "Tick or untick the version on show to keep"],
  ["Enter", "Keep the ticked versions"],
  ["⌘ ⌫", "Discard this photo's versions"],
  ["I", "Show or hide Claude's notes"],
  ["B", "Dark, grey or light background"],
  ["Esc", "Zoom out, leave a layout, then back to the album"],
];

function Shortcuts({ onClose }: { onClose: () => void }) {
  return (
    <div className={styles.helpBackdrop} onMouseDown={onClose}>
      <div className={styles.help} role="dialog" aria-label="Keyboard shortcuts">
        <h2>Keyboard shortcuts</h2>
        <dl>
          {SHORTCUTS.map(([k, v]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
