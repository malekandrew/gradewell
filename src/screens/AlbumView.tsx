import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Album } from "../lib/api";
import { useSelection } from "../lib/useSelection";
import { inApp, rejectPhotos, saveSettings, stageOf, type RejectMode, type Settings, type Stage } from "../lib/api";
import type { Mark } from "../lib/useMarks";
import { QuickLook } from "../components/QuickLook";
import { KeyboardGuide } from "../components/KeyboardGuide";
import type { PhotosState } from "../lib/useAlbums";
import { PhotoTile } from "../components/PhotoTile";
import { ProfilePicker } from "../components/ProfilePicker";
import type { ProfileList } from "../lib/api";
import type { useGrading } from "../lib/useGrading";
import { FirstRunTips } from "../components/FirstRunTips";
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
  /** Culling marks in this album, by photo. */
  marks: Record<string, Mark>;
  /** Sets the mark on the photos (or clears it if they all have it); null clears. */
  onMark: (photoIds: string[], mark: Mark | null) => void;
  onClearMarks: (photoIds: string[]) => void;
  settings: Settings | null;
  onSettings: (s: Settings) => void;
  /** The review view is open on top: leave the keyboard to it. */
  paused: boolean;
  onOpenSetup: () => void;
}

const TAB = "gradewell.albumTab";
type Tab = Stage | "all";
const TABS: [Tab, string, string][] = [
  ["toGrade", "To grade", "Photos not graded yet, or whose grading failed or was discarded"],
  ["toReview", "To review", "Graded photos waiting for you to keep a version"],
  ["graded", "Graded", "Photos with a version kept: the finished ones"],
  ["all", "All", "Every photo in the folder"],
];
const EMPTY: Record<Tab, string> = {
  toGrade: "Every photo here has been graded. New photos added to the folder show up here.",
  toReview: "Nothing is waiting for review. Grade some photos and they will appear here.",
  graded: "No finished photos yet. Keep a version in the review and the photo moves here.",
  all: "",
};

/** One album: its header and a grid of its photos, read in place. */
export function AlbumView({ album, photos, onRefresh, onRemove, profiles, onChooseProfile, onManageProfiles, grading, onReview, picks, onKeepTicked, marks, onMark, onClearMarks, settings, onSettings, paused, onOpenSetup }: Props) {
  const count = photos.kind === "ready" ? photos.photos.length : null;
  const all = useMemo(() => (photos.kind === "ready" ? photos.photos : []), [photos]);
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem(`${TAB}.${album.id}`) as Tab) || "all");
  useEffect(() => setTab((localStorage.getItem(`${TAB}.${album.id}`) as Tab) || "all"), [album.id]);
  const chooseTab = (t: Tab) => {
    localStorage.setItem(`${TAB}.${album.id}`, t);
    setTab(t);
  };
  const stages = useMemo(() => {
    const out: Record<string, Stage> = {};
    for (const p of all) out[p.id] = stageOf(p, grading.statuses[`${album.id}/${p.id}`]?.status);
    return out;
  }, [all, grading.statuses, album.id]);
  const counts = useMemo(() => {
    const c = { all: all.length, toGrade: 0, toReview: 0, graded: 0 };
    for (const p of all) c[stages[p.id]]++;
    return c;
  }, [all, stages]);
  const list = useMemo(() => (tab === "all" ? all : all.filter((p) => stages[p.id] === tab)), [all, stages, tab]);
  const ids = useMemo(() => list.map((p) => p.id), [list]);
  const selection = useSelection(ids);
  const { clear, selectAll } = selection;

  // A new album starts with nothing selected.
  useEffect(() => clear(), [album.id, clear]);

  // The photo with the keyboard outline, moved with the arrow keys.
  const [cursorId, setCursorId] = useState<string | null>(null);
  const cursor = Math.max(0, ids.indexOf(cursorId ?? ""));
  const [look, setLook] = useState<number | null>(null);
  const [guide, setGuide] = useState(false);
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  // Keep the outlined photo in view.
  useEffect(() => {
    const el = grid.current?.children[cursor] as HTMLElement | undefined;
    if (cursorId) el?.scrollIntoView({ block: "nearest" });
  }, [cursor, cursorId]);

  /** Photos a mark applies to: the selection, or the outlined photo. */
  const targets = useCallback(() => (selection.selected.size > 0 ? [...selection.selected] : ids[cursor] ? [ids[cursor]] : []), [selection.selected, ids, cursor]);

  const open = useCallback(
    (i: number) => {
      const p = list[i];
      if (!p) return;
      if (stages[p.id] === "toGrade") setLook(i);
      else onReview(p.id);
    },
    [list, stages, onReview],
  );

  // The album is driven from the keyboard too: arrows move, Space looks closer, G and X mark.
  useEffect(() => {
    if (paused || look !== null || guide || applying) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === "a") {
          e.preventDefault();
          selectAll();
        }
        return;
      }
      if (e.altKey || ids.length === 0) return;
      const cols = columns(grid.current);
      const move = (to: number) => {
        e.preventDefault();
        setCursorId(ids[Math.min(ids.length - 1, Math.max(0, to))]);
      };
      switch (e.key) {
        case "ArrowRight":
          return move(cursorId ? cursor + 1 : 0);
        case "ArrowLeft":
          return move(cursor - 1);
        case "ArrowDown":
          return move(cursorId ? cursor + cols : 0);
        case "ArrowUp":
          return move(cursor - cols);
        case " ":
          e.preventDefault();
          setCursorId(ids[cursor]);
          return setLook(cursor);
        case "Enter":
          e.preventDefault();
          return open(cursor);
        case "g":
        case "G": {
          const t = targets();
          const ok = t.filter((id) => stages[id] === "toGrade");
          if (ok.length < t.length) setNotice("Already graded photos aren't marked. Select them and use Grade again… to redo them.");
          return ok.length > 0 && onMark(ok, "grade");
        }
        case "x":
        case "X":
          return onMark(targets(), "reject");
        case "u":
        case "U":
          return onMark(targets(), null);
        case "?":
          return setGuide(true);
        case "Escape":
          return clear();
      }
    };
    const up = (e: KeyboardEvent) => e.key === " " && e.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", up);
    };
  }, [selectAll, clear, paused, look, guide, applying, ids, cursor, cursorId, open, onMark, targets, stages]);

  // Marks on photos still in the album.
  const toGradeMarked = all.filter((p) => marks[p.id] === "grade").map((p) => p.id);
  const toRejectMarked = all.filter((p) => marks[p.id] === "reject").map((p) => p.id);

  const apply = async (mode: RejectMode) => {
    setApplying(false);
    try {
      if (settings && settings.reject.mode !== mode) onSettings(await saveSettings({ ...settings, reject: { mode } }));
    } catch (e) {
      setNotice(String(e));
      return;
    }
    const failed: string[] = [];
    if (toRejectMarked.length > 0) {
      const results = await rejectPhotos(album.id, toRejectMarked).catch((e) => toRejectMarked.map((photoId) => ({ photoId, error: String(e) })));
      for (const r of results) if (r.error) failed.push(`${r.photoId}: ${r.error}`);
      onClearMarks(results.filter((r) => !r.error).map((r) => r.photoId));
    }
    if (toGradeMarked.length > 0) {
      // Grading runs in the background; its progress shows in the bar.
      onClearMarks(toGradeMarked);
      grading.start(album.id, toGradeMarked).catch((e) => setNotice(`Grading could not start: ${String(e)}`));
    }
    onRefresh();
    const rejected = toRejectMarked.length - failed.filter((f) => toRejectMarked.some((id) => f.startsWith(`${id}:`))).length;
    setNotice(
      failed.length > 0
        ? `Some photos could not be done: ${failed.join("; ")}`
        : [toGradeMarked.length > 0 && `Grading ${plural(toGradeMarked.length)}`, rejected > 0 && `${plural(rejected)} moved to ${mode === "trash" ? "the Trash" : "the Rejected folder"}`]
            .filter(Boolean)
            .join(" · ") + ".",
    );
  };

  const n = selection.selected.size;
  const toReview = all.filter((p) => stages[p.id] === "toReview");
  const finished = all.filter((p) => stages[p.id] === "graded");
  const tickedPhotos = toReview.filter((p) => (picks[p.id]?.length ?? 0) > 0).length;
  // Review starts at the first selected photo still to review, or the first one.
  const reviewStart = toReview.find((p) => selection.selected.has(p.id)) ?? toReview[0];
  // Grading only ever takes photos still to grade; graded ones need "Grade again".
  const selectedToGrade = [...selection.selected].filter((id) => stages[id] === "toGrade");
  const selectedGraded = [...selection.selected].filter((id) => stages[id] !== "toGrade");
  const marked = toGradeMarked.length + toRejectMarked.length;

  const gradeNow = (photoIds: string[]) => {
    void grading.start(album.id, photoIds).catch((e) => setNotice(`Grading could not start: ${String(e)}`));
    selection.clear();
  };

  // Photos whose last grading failed, offered again once the queue is idle.
  const failedPhotos = useMemo(
    () =>
      all.filter((p) => (grading.statuses[`${album.id}/${p.id}`]?.status ?? p.job?.status) === "failed"),
    [all, grading.statuses, album.id],
  );
  const failedKey = failedPhotos.map((p) => p.id).join(",");
  const [failuresSeen, setFailuresSeen] = useState("");
  const failure = failedPhotos.length > 0 && failuresSeen !== failedKey && !grading.progress?.running ? failedPhotos : null;
  const firstError = failure && (grading.statuses[`${album.id}/${failure[0].id}`]?.error ?? failure[0].job?.error ?? null);
  // Problems the setup check can explain and fix: sign-in, missing tools.
  const needsSetup = !!firstError && /sign-in|setup check|not found|LightCraft is not running/i.test(firstError);

  const gradeAgain = async () => {
    const message = `Grade ${plural(selectedGraded.length)} again? Their current versions are replaced; anything you already kept stays.`;
    let ok = true;
    if (inApp) {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      ok = await ask(message, { title: "Grade again", kind: "warning", okLabel: "Grade again", cancelLabel: "Cancel" });
    } else ok = window.confirm(message);
    if (ok) gradeNow(selectedGraded);
  };

  /**
   * The one main action, which follows where you are: marks waiting win,
   * then each tab's own next step.
   */
  const primary: { label: string; title: string; run: () => void; disabled?: boolean } = (() => {
    if (marked > 0) {
      const parts = [toGradeMarked.length > 0 && `Grade ${toGradeMarked.length}`, toRejectMarked.length > 0 && `reject ${toRejectMarked.length}`].filter(Boolean).join(" · ");
      return {
        label: `${parts.charAt(0).toUpperCase()}${parts.slice(1)}…`,
        title: "Do what you marked: grade the photos marked G and move the ones marked X out of the album",
        run: () => setApplying(true),
        disabled: toGradeMarked.length > 0 && !profiles,
      };
    }
    if (tab === "toReview" || (tab !== "toGrade" && selectedToGrade.length === 0 && toReview.length > 0 && tab !== "graded")) {
      if (tickedPhotos > 0)
        return { label: `Keep ticked (${tickedPhotos})…`, title: "See everything you ticked and keep it all at once", run: onKeepTicked };
      return {
        label: toReview.length > 0 ? `Review ${toReview.length}` : "Review",
        title: toReview.length > 0 ? "Compare versions and tick the ones to keep" : "Nothing waiting for review",
        run: () => reviewStart && onReview(reviewStart.id),
        disabled: !reviewStart,
      };
    }
    if (tab === "graded") {
      return {
        label: finished.length > 0 ? `Look at ${finished.length} graded` : "Nothing graded yet",
        title: "Look through the finished photos",
        run: () => finished[0] && onReview((finished.find((p) => selection.selected.has(p.id)) ?? finished[0]).id),
        disabled: finished.length === 0,
      };
    }
    return {
      label: selectedToGrade.length > 0 ? `Grade ${plural(selectedToGrade.length)}` : "Grade photos",
      title: selectedToGrade.length > 0 ? "Grade the selected photos with the chosen profile" : "Select photos, or mark them with G, to grade",
      run: () => gradeNow(selectedToGrade),
      disabled: selectedToGrade.length === 0 || !profiles,
    };
  })();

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
        {selectedGraded.length > 0 && marked === 0 && (
          <button type="button" className="btn" onClick={() => void gradeAgain()} title="Grade already graded photos again, replacing their versions">
            Grade again…
          </button>
        )}
        {/* The profile only matters where something can be graded. */}
        {(tab === "toGrade" || tab === "all" || marked > 0 || selectedGraded.length > 0) && (
          <ProfilePicker list={profiles} onChoose={onChooseProfile} onManage={onManageProfiles} />
        )}
        <button type="button" className="btn btn-primary" disabled={primary.disabled} title={primary.title} onClick={primary.run}>
          {primary.label}
        </button>
      </header>

      {all.length > 0 && (
        <nav className={styles.tabs} aria-label="Show">
          {TABS.map(([t, name, hint]) => (
            <button key={t} type="button" aria-pressed={tab === t} className={styles.tab} onClick={() => chooseTab(t)} title={hint}>
              {name}
              <span className={styles.tabCount}>{counts[t]}</span>
            </button>
          ))}
          <span className={styles.spacer} />
          <button type="button" className={styles.tab} onClick={() => setGuide(true)} title="Keyboard shortcuts (?)">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2.5" y="6" width="19" height="12" rx="2" />
              <path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M6.5 14h.01M17.5 14h.01M9 14h6" />
            </svg>
            Keyboard
          </button>
        </nav>
      )}

      {(toGradeMarked.length > 0 || toRejectMarked.length > 0) && (
        <div className={styles.marksBar}>
          <span>
            Marked: {toGradeMarked.length > 0 && <strong className={styles.gradeText}>{toGradeMarked.length} to grade</strong>}
            {toGradeMarked.length > 0 && toRejectMarked.length > 0 && " · "}
            {toRejectMarked.length > 0 && <strong className={styles.rejectText}>{toRejectMarked.length} to reject</strong>}
          </span>
          <span className={styles.spacer} />
          <span className={styles.barHint}>The main button above does it all at once.</span>
          <button type="button" className="btn" onClick={() => onClearMarks([...toGradeMarked, ...toRejectMarked])}>
            Clear marks
          </button>
        </div>
      )}
      {notice && (
        <div className={styles.notice} role="status">
          {notice}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {failure && (
        <div className={styles.failure} role="alert">
          <span className={styles.failureText}>
            <strong>
              {failure.length === 1 ? `${failure[0].id} didn’t finish grading` : `${failure.length} photos didn’t finish grading`}
            </strong>
            {firstError && <span>{firstError}</span>}
          </span>
          {needsSetup && (
            <button type="button" className="btn" onClick={onOpenSetup}>
              Open setup check
            </button>
          )}
          <button type="button" className="btn" onClick={() => gradeNow(failure.map((p) => p.id))} disabled={!profiles}>
            Try again
          </button>
          <button type="button" className={styles.failureClose} onClick={() => setFailuresSeen(failedKey)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {grading.progress?.running && <GradingBar progress={grading.progress} onCancel={() => void grading.cancel()} />}

      <div className={styles.body}>
        {photos.kind === "ready" && photos.photos.length > 0 && <FirstRunTips />}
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
        {photos.kind === "ready" && photos.photos.length > 0 && list.length === 0 && <p className={styles.note}>{EMPTY[tab]}</p>}
        {photos.kind === "ready" && list.length > 0 && (
          <div className={styles.grid} ref={grid}>
            {list.map((p, i) => (
              <PhotoTile
                key={p.id}
                photo={p}
                index={i}
                selected={selection.selected.has(p.id)}
                live={grading.statuses[`${album.id}/${p.id}`]}
                onToggle={(index, e) => {
                  setCursorId(p.id);
                  selection.toggle(index, e.shiftKey);
                }}
                onOpen={() => open(i)}
                mark={marks[p.id]}
                cursor={cursorId === p.id}
                stage={stages[p.id]}
                ticked={picks[p.id]?.length ?? 0}
              />
            ))}
          </div>
        )}
      </div>

      {look !== null && (
        <QuickLook
          album={album}
          photos={list}
          index={Math.min(look, list.length - 1)}
          onIndex={(i) => {
            setLook(i);
            setCursorId(ids[i]);
          }}
          marks={marks}
          onMark={(id, mark) => {
            if (mark === "grade" && stages[id] !== "toGrade") setNotice("Already graded photos aren't marked. Select them and use Grade again… to redo them.");
            else onMark([id], mark);
          }}
          onClose={() => setLook(null)}
        />
      )}
      {guide && <KeyboardGuide screen="album" onClose={() => setGuide(false)} />}
      {applying && (
        <ApplyMarks
          grade={toGradeMarked}
          reject={toRejectMarked}
          profile={profiles?.profiles.find((p) => p.id === profiles.activeId)?.name ?? null}
          mode={settings?.reject.mode ?? "trash"}
          onApply={(m) => void apply(m)}
          onClose={() => setApplying(false)}
        />
      )}
    </>
  );
}

const plural = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** How many tiles fit in a row of the grid. */
function columns(grid: HTMLElement | null): number {
  if (!grid) return 1;
  const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
  return Math.max(1, cols);
}

/** Confirms what Apply will do before any file moves. */
function ApplyMarks({
  grade,
  reject,
  profile,
  mode: initial,
  onApply,
  onClose,
}: {
  grade: string[];
  reject: string[];
  profile: string | null;
  mode: RejectMode;
  onApply: (mode: RejectMode) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState(initial);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-title"
        onSubmit={(e) => {
          e.preventDefault();
          onApply(mode);
        }}
      >
        <h2 id="apply-title">Do what you marked</h2>
        {grade.length > 0 && (
          <section>
            <h3 className={styles.gradeText}>Grade {plural(grade.length)}</h3>
            <p>{profile ? `With the “${profile}” profile.` : "Choose a profile first."} They move to To review when they are done.</p>
            <p className={styles.names}>{grade.join(", ")}</p>
          </section>
        )}
        {reject.length > 0 && (
          <section>
            <h3 className={styles.rejectText}>Reject {plural(reject.length)}</h3>
            <p>Their RAW and JPEG files leave the album, with any grading work. Nothing is deleted outright.</p>
            <p className={styles.names}>{reject.join(", ")}</p>
            <label className={styles.choice}>
              <input type="radio" name="reject-mode" checked={mode === "trash"} onChange={() => setMode("trash")} />
              Move them to the Trash (you can put them back from there)
            </label>
            <label className={styles.choice}>
              <input type="radio" name="reject-mode" checked={mode === "folder"} onChange={() => setMode("folder")} />
              Move them into a Rejected folder inside the album
            </label>
          </section>
        )}
        <div className={styles.actions}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" autoFocus>
            {[grade.length > 0 && `Grade ${grade.length}`, reject.length > 0 && `reject ${reject.length}`].filter(Boolean).join(" and ").replace(/^r/, "R")}
          </button>
        </div>
      </form>
    </div>
  );
}
