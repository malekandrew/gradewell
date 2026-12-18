import { useEffect, useRef, useState } from "react";
import { deleteProfile, describeProfile, inApp, saveProfile, type Profile, type ProfileList } from "../lib/api";
import styles from "./ProfileManager.module.css";

const BLANK: Profile = {
  id: "",
  name: "",
  versions: { natural: true, vivid: false, adaptive: false, bw: false },
  crop: false,
  aiMasks: false,
  grain: false,
};

interface Props {
  list: ProfileList;
  onChange: () => Promise<void>;
  onClose: () => void;
}

/** Create, edit and delete grading profiles. */
export function ProfileManager({ list, onChange, onClose }: Props) {
  const [selectedId, setSelectedId] = useState<string>(list.activeId);
  const [draft, setDraft] = useState<Profile>(() => list.profiles.find((p) => p.id === list.activeId) ?? BLANK);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const pick = (p: Profile | null) => {
    setSelectedId(p?.id ?? "");
    setDraft(p ? structuredClone(p) : { ...BLANK, versions: { ...BLANK.versions } });
    setError(null);
    if (!p) setTimeout(() => nameRef.current?.focus(), 0);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await saveProfile(draft);
      await onChange();
      setSelectedId(saved.id);
      setDraft(saved);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const message = `Delete the profile “${draft.name}”? Photos graded with it keep their versions.`;
    if (inApp) {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      if (!(await ask(message, { title: "Delete profile", kind: "warning", okLabel: "Delete", cancelLabel: "Cancel" }))) return;
    }
    try {
      const next = await deleteProfile(draft.id);
      await onChange();
      pick(next.profiles[0]);
    } catch (e) {
      setError(String(e));
    }
  };

  const setVersion = (k: keyof Profile["versions"], on: boolean) => setDraft((d) => ({ ...d, versions: { ...d.versions, [k]: on } }));
  const isNew = draft.id === "";

  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="profiles-title" className={styles.sheet}>
        <nav className={styles.list} aria-label="Profiles">
          <h2 id="profiles-title" className={styles.heading}>
            Profiles
          </h2>
          {list.profiles.map((p) => (
            <button
              type="button"
              key={p.id}
              className={`${styles.entry} ${p.id === selectedId ? styles.entryOn : ""}`}
              aria-current={p.id === selectedId ? "true" : undefined}
              onClick={() => pick(p)}
            >
              <span className={styles.entryName}>{p.name}</span>
              <span className={styles.entrySub}>{describeProfile(p)}</span>
            </button>
          ))}
          {isNew && (
            <div className={`${styles.entry} ${styles.entryOn}`}>
              <span className={styles.entryName}>{draft.name || "New profile"}</span>
              <span className={styles.entrySub}>Not saved yet</span>
            </div>
          )}
          <button type="button" className={styles.add} onClick={() => pick(null)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New profile
          </button>
        </nav>

        <form
          className={styles.editor}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Profile name</span>
            <input
              ref={nameRef}
              type="text"
              value={draft.name}
              placeholder="e.g. Night street"
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          </label>

          <fieldset className={styles.group}>
            <legend className={styles.groupLabel}>Versions to make</legend>
            <Option
              checked={draft.versions.natural}
              onChange={(v) => setVersion("natural", v)}
              title="Natural"
              hint="Balanced and true to the scene."
            />
            <Option
              checked={draft.versions.vivid}
              onChange={(v) => setVersion("vivid", v)}
              title="Vivid"
              hint="Punchy, contrasty and deep, pushed the way the photo wants."
            />
            <Option
              checked={draft.versions.adaptive}
              onChange={(v) => setVersion("adaptive", v)}
              title="Adaptive"
              hint="A creative colour filter picked and tuned for each photo, like choosing a film stock."
            />
            <Option
              checked={draft.versions.bw}
              onChange={(v) => setVersion("bw", v)}
              title="Black and white"
              hint="A black and white conversion tuned to the photo, not just desaturated."
            />
          </fieldset>

          <fieldset className={styles.group}>
            <legend className={styles.groupLabel}>Allowed changes</legend>
            <Option
              checked={draft.crop}
              onChange={(v) => setDraft((d) => ({ ...d, crop: v }))}
              title="Crop and straighten"
              hint="Off keeps the full frame; only colour and tone change."
            />
            <Option
              checked={draft.aiMasks}
              onChange={(v) => setDraft((d) => ({ ...d, aiMasks: v }))}
              title="AI masks for sky and subject"
              hint="Needs the SAM 3 model. Falls back to LightCraft's built-in masks."
            />
            <Option
              checked={!!draft.grain}
              onChange={(v) => setDraft((d) => ({ ...d, grain: v }))}
              title="Add subtle grain to every version"
              hint="Natural gets a very fine grain too. Off keeps Natural clean; the other versions always get a light grain tuned to their look."
            />
          </fieldset>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <div className={styles.actions}>
            {!isNew && (
              <button type="button" className={`btn ${styles.delete}`} onClick={() => void remove()} disabled={list.profiles.length < 2}>
                Delete
              </button>
            )}
            <span className={styles.spacer} />
            <button type="button" className="btn" onClick={onClose}>
              Done
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {isNew ? "Create profile" : "Save profile"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function Option({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string }) {
  return (
    <label className={styles.option}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={styles.box} aria-hidden="true">
        {checked && (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <span className={styles.optionText}>
        <span className={styles.optionTitle}>{title}</span>
        <span className={styles.optionHint}>{hint}</span>
      </span>
    </label>
  );
}
