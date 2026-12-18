import { useEffect, useState } from "react";
import styles from "./FirstRunTips.module.css";

const SEEN = "gradewell.tipsSeen";
/** Sent by Help › Getting Started to show the tips again. */
export const SHOW_TIPS = "gradewell:tips";

const STEPS: { title: string; keys: string[]; text: string }[] = [
  {
    title: "Cull",
    keys: ["←", "→", "Space", "G", "X"],
    text: "Move through the photos with the arrows, Space to look large. Mark keepers to grade with G and rejects with X.",
  },
  {
    title: "Grade",
    keys: ["Profile"],
    text: "Pick a profile and press the main button. Claude reads and grades each photo in LightCraft, a few minutes each, while you carry on.",
  },
  {
    title: "Review and keep",
    keys: ["1", "–", "5", "Space"],
    text: "Switch between the original and each version with 1 to 5, tick the ones you like with Space, then keep them all at once.",
  },
];

/** A short getting-started card, shown the first time an album opens. */
export function FirstRunTips() {
  const [show, setShow] = useState(() => !localStorage.getItem(SEEN));
  useEffect(() => {
    const again = () => setShow(true);
    window.addEventListener(SHOW_TIPS, again);
    return () => window.removeEventListener(SHOW_TIPS, again);
  }, []);
  if (!show) return null;
  const done = () => {
    localStorage.setItem(SEEN, "1");
    setShow(false);
  };
  return (
    <section className={styles.card} aria-labelledby="tips-title">
      <div className={styles.head}>
        <h2 id="tips-title">Getting started</h2>
        <span className={styles.more}>
          Press <kbd>?</kbd> for every shortcut · <kbd>⌘</kbd>
          <kbd>,</kbd> for Settings
        </span>
        <button type="button" className="btn" onClick={done}>
          Got it
        </button>
      </div>
      <ol className={styles.steps}>
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <span className={styles.num}>{i + 1}</span>
            <div>
              <h3>
                {s.title}
                <span className={styles.keys}>
                  {s.keys.map((k, j) => (k === "–" ? <span key={j}>–</span> : <kbd key={j}>{k}</kbd>))}
                </span>
              </h3>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
