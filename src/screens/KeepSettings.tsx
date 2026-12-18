import { useEffect, useState } from "react";
import { chooseFolder, saveSettings, type KeepMode, type KeepSettings as Keep, type Settings } from "../lib/api";
import styles from "./KeepSettings.module.css";

interface Props {
  settings: Settings;
  onSaved: (s: Settings) => void;
  onClose: () => void;
}

const MODES: { mode: KeepMode; title: string; hint: string }[] = [
  {
    mode: "beside",
    title: "Save next to the original",
    hint: "Adds IMG_4021-natural.jpg beside IMG_4021.JPG. Nothing is moved or overwritten.",
  },
  {
    mode: "replace",
    title: "Replace the original",
    hint: "The kept version takes the original JPEG's name. The original moves into an Originals folder in the album, so it is never lost.",
  },
  {
    mode: "folder",
    title: "Export to a folder",
    hint: "Saves kept versions in a folder of your choice, or in a Graded folder inside the album.",
  },
];

/** What Keep does with the versions you pick. */
export function KeepSettings({ settings, onSaved, onClose }: Props) {
  const [keep, setKeep] = useState(settings.keep);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveSettings({ ...settings, keep }));
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="keep-title"
        className={styles.sheet}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 id="keep-title">When you keep a version</h2>
        <KeepOptions keep={keep} onChange={setKeep} />

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

/** The Keep choices, shared by the settings dialog and the keep summary. */
export function KeepOptions({ keep, onChange }: { keep: Keep; onChange: (k: Keep) => void }) {
  const setKeep = (f: (k: Keep) => Keep) => onChange(f(keep));
  const pickFolder = async () => {
    const folder = await chooseFolder("Choose where kept photos go");
    if (folder) setKeep((k) => ({ ...k, folder }));
  };
  return (
    <>
      <fieldset className={styles.group}>
        <legend className={styles.groupLabel}>Where it goes</legend>
        {MODES.map((m) => (
          <label key={m.mode} className={styles.option}>
            <input type="radio" name="keep-mode" checked={keep.mode === m.mode} onChange={() => setKeep((k) => ({ ...k, mode: m.mode }))} />
            <span className={styles.radio} aria-hidden="true" />
            <span className={styles.text}>
              <span className={styles.title}>{m.title}</span>
              <span className={styles.hint}>{m.hint}</span>
              {m.mode === "replace" && keep.mode === "replace" && (
                <Check checked={keep.moveRaw} onChange={(v) => setKeep((k) => ({ ...k, moveRaw: v }))} title="Move the RAW file into Originals too" />
              )}
              {m.mode === "folder" && keep.mode === "folder" && (
                <span className={styles.folderRow}>
                  <code className={styles.folder} title={keep.folder ?? undefined}>
                    {keep.folder ?? "Graded folder inside the album"}
                  </code>
                  <button type="button" className="btn" onClick={() => void pickFolder()}>
                    Choose…
                  </button>
                  {keep.folder && (
                    <button type="button" className="btn" onClick={() => setKeep((k) => ({ ...k, folder: null }))}>
                      Use album
                    </button>
                  )}
                </span>
              )}
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.groupLabel}>Afterwards</legend>
        <label className={styles.option}>
          <input type="checkbox" checked={keep.removeWork} onChange={(e) => setKeep((k) => ({ ...k, removeWork: e.target.checked }))} />
          <span className={styles.box} aria-hidden="true">
            {keep.removeWork && <Tick />}
          </span>
          <span className={styles.text}>
            <span className={styles.title}>Remove the work files</span>
            <span className={styles.hint}>
              Deletes the versions you didn’t keep and the working copies in the hidden .gradewell folder, to save space. Claude’s notes stay.
            </span>
          </span>
        </label>
      </fieldset>
    </>
  );
}

function Check({ checked, onChange, title }: { checked: boolean; onChange: (v: boolean) => void; title: string }) {
  return (
    <label className={styles.sub}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={styles.box} aria-hidden="true">
        {checked && <Tick />}
      </span>
      {title}
    </label>
  );
}

function Tick() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
