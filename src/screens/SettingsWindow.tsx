import { useEffect, useState } from "react";
import { saveSettings, type Model, type RejectMode, type Settings } from "../lib/api";
import type { UpdateState } from "../lib/updater";
import { KeepOptions } from "./KeepSettings";
import styles from "./SettingsWindow.module.css";
import opt from "./KeepSettings.module.css";

export type Section = "grading" | "keep" | "culling" | "updates";

const SECTIONS: { id: Section; title: string }[] = [
  { id: "grading", title: "Grading" },
  { id: "keep", title: "Keep" },
  { id: "culling", title: "Culling" },
  { id: "updates", title: "Updates" },
];

const MODELS: { id: Model; title: string; hint: string }[] = [
  { id: "default", title: "Claude CLI default", hint: "Uses whatever model your Claude plan and CLI pick by default." },
  { id: "opus", title: "Opus", hint: "Claude's most capable model: the most careful eye for each photo. Uses more of your plan." },
  { id: "sonnet", title: "Sonnet", hint: "Faster and lighter on your plan, still a careful grader." },
];

const REJECTS: { id: RejectMode; title: string; hint: string }[] = [
  { id: "trash", title: "Move to the Trash", hint: "The RAW and JPEG go to the macOS Trash, so you can put them back." },
  { id: "folder", title: "Move to a Rejected folder", hint: "They move into a Rejected folder inside the album." },
];

interface Props {
  settings: Settings;
  onSaved: (s: Settings) => void;
  update: UpdateState;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
  onOpenSetup: () => void;
  version: string;
  skillsVersion: string | null;
  section?: Section;
  onClose: () => void;
}

/** Every setting in one place, saved as you change it. */
export function SettingsWindow({ settings, onSaved, update, onCheckUpdates, onInstallUpdate, onOpenSetup, version, skillsVersion, section: initial = "grading", onClose }: Props) {
  const [section, setSection] = useState<Section>(initial);
  const [draft, setDraft] = useState(settings);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.key === "w" && e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [onClose]);

  const change = (next: Settings) => {
    setDraft(next);
    setError(null);
    saveSettings(next).then(onSaved, (e) => setError(String(e)));
  };

  return (
    <div className={opt.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="settings-title" className={styles.window}>
        <nav className={styles.nav} aria-label="Settings sections">
          <h2 id="settings-title">Settings</h2>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={s.id === section ? styles.navOn : undefined}
              aria-current={s.id === section ? "page" : undefined}
              onClick={() => setSection(s.id)}
            >
              {s.title}
            </button>
          ))}
        </nav>

        <div className={styles.body}>
          {section === "grading" && (
            <>
              <fieldset className={opt.group}>
                <legend className={opt.groupLabel}>Claude model</legend>
                {MODELS.map((m) => (
                  <Radio
                    key={m.id}
                    name="model"
                    checked={draft.grading.model === m.id}
                    onChange={() => change({ ...draft, grading: { ...draft.grading, model: m.id } })}
                    title={m.title}
                    hint={m.hint}
                  />
                ))}
              </fieldset>
              <fieldset className={opt.group}>
                <legend className={opt.groupLabel}>Gradewell’s check</legend>
                <Checkbox
                  checked={draft.grading.fixPass}
                  onChange={(v) => change({ ...draft, grading: { ...draft.grading, fixPass: v } })}
                  title="Send problems back to Claude to fix"
                  hint="Gradewell always measures each export against the original (blown or grey whites, crushed shadows, skin colour). With this on, anything it finds goes back to Claude for one fix pass."
                />
              </fieldset>
              <p className={styles.note}>Profiles, the versions each one makes and grain, are under Profile › Manage profiles… in the album toolbar.</p>
            </>
          )}

          {section === "keep" && (
            <KeepOptions keep={draft.keep} onChange={(keep) => change({ ...draft, keep })} />
          )}

          {section === "culling" && (
            <fieldset className={opt.group}>
              <legend className={opt.groupLabel}>Photos you reject with X</legend>
              {REJECTS.map((r) => (
                <Radio
                  key={r.id}
                  name="reject"
                  checked={draft.reject.mode === r.id}
                  onChange={() => change({ ...draft, reject: { mode: r.id } })}
                  title={r.title}
                  hint={r.hint}
                />
              ))}
            </fieldset>
          )}

          {section === "updates" && (
            <>
              <fieldset className={opt.group}>
                <legend className={opt.groupLabel}>Updates</legend>
                <Checkbox
                  checked={draft.updates.checkOnStart}
                  onChange={(v) => change({ ...draft, updates: { checkOnStart: v } })}
                  title="Check for updates when Gradewell opens"
                  hint="Updates come from Gradewell’s GitHub releases and bring the newest grading skills with them."
                />
              </fieldset>
              <div className={styles.about}>
                <p>
                  Gradewell {version}
                  {skillsVersion && <span> · grading skills {skillsVersion}</span>}
                </p>
                <p className={styles.updateState}>{describeUpdate(update)}</p>
                <div className={styles.buttons}>
                  {update.kind === "available" ? (
                    <button type="button" className="btn btn-primary" onClick={onInstallUpdate}>
                      Install {update.version} and restart
                    </button>
                  ) : (
                    <button type="button" className="btn" onClick={onCheckUpdates} disabled={update.kind === "checking" || update.kind === "downloading"}>
                      Check now
                    </button>
                  )}
                  <button type="button" className="btn" onClick={onOpenSetup}>
                    Run the setup check…
                  </button>
                </div>
              </div>
            </>
          )}

          {error && (
            <p className={opt.error} role="alert">
              {error}
            </p>
          )}
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close settings">
          ×
        </button>
      </div>
    </div>
  );
}

function describeUpdate(u: UpdateState): string {
  switch (u.kind) {
    case "idle":
      return "Not checked yet.";
    case "checking":
      return "Checking…";
    case "none":
      return "You have the latest version.";
    case "available":
      return `Version ${u.version} is available.`;
    case "downloading":
      return `Downloading ${u.version}${u.percent !== null ? ` · ${u.percent}%` : "…"}`;
    case "error":
      return `Couldn’t check: ${u.message}`;
  }
}

function Radio({ name, checked, onChange, title, hint }: { name: string; checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className={opt.option}>
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span className={opt.radio} aria-hidden="true" />
      <span className={opt.text}>
        <span className={opt.title}>{title}</span>
        <span className={opt.hint}>{hint}</span>
      </span>
    </label>
  );
}

function Checkbox({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string }) {
  return (
    <label className={opt.option}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={opt.box} aria-hidden="true">
        {checked && (
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </span>
      <span className={opt.text}>
        <span className={opt.title}>{title}</span>
        <span className={opt.hint}>{hint}</span>
      </span>
    </label>
  );
}
