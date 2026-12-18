import { useState } from "react";
import styles from "./KeyboardGuide.module.css";

type Group = "view" | "compare" | "keep" | "move";

/** What each key does in the review, by the key's id on the drawing below. */
const KEYS: Record<string, { label: string; text: string; group: Group }> = {
  esc: { label: "Back", text: "Zoom out, leave a layout, then back to the album", group: "move" },
  "1": { label: "Original", text: "Show the original", group: "view" },
  "2": { label: "Natural", text: "Show the second version in the strip (usually Natural)", group: "view" },
  "3": { label: "Vivid", text: "Show the third version in the strip (usually Vivid)", group: "view" },
  "4": { label: "Adaptive", text: "Show the fourth version in the strip (usually Adaptive)", group: "view" },
  "5": { label: "B&W", text: "Show the fifth version in the strip (usually B&W)", group: "view" },
  "?": { label: "Help", text: "Show or hide this keyboard guide", group: "move" },
  delete: { label: "⌘ Discard", text: "With ⌘: discard this photo's versions (asks first)", group: "keep" },
  i: { label: "Notes", text: "Show or hide Claude's notes", group: "view" },
  s: { label: "Split", text: "Split view with a divider you drag", group: "compare" },
  g: { label: "All", text: "All versions at once", group: "compare" },
  k: { label: "Tick", text: "Tick or untick the version on show to keep", group: "keep" },
  return: { label: "Keep…", text: "Open the summary and keep everything ticked", group: "keep" },
  z: { label: "Zoom", text: "Zoom to 100% and back to fit (or click the photo)", group: "view" },
  c: { label: "Side by side", text: "Side by side, zoomed and moved together", group: "compare" },
  b: { label: "Backdrop", text: "Dark, grey or light background", group: "view" },
  space: { label: "Tick to keep", text: "Tick or untick the version on show to keep", group: "keep" },
  left: { label: "Prev", text: "Previous photo", group: "move" },
  right: { label: "Next", text: "Next photo", group: "move" },
  up: { label: "Version", text: "Previous version", group: "view" },
  down: { label: "Version", text: "Next version", group: "view" },
};

const GROUPS: [Group, string][] = [
  ["view", "Look"],
  ["compare", "Compare"],
  ["keep", "Keep"],
  ["move", "Move around"],
];

// A compact Mac keyboard: [id, glyph, width in key units].
type Key = [string, string, number?];
const ROWS: Key[][] = [
  [["esc", "esc", 1.5], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["7", "7"], ["8", "8"], ["9", "9"], ["0", "0"], ["-", "-"], ["=", "="], ["delete", "delete", 1.5]],
  [["tab", "tab", 1.5], ["q", "Q"], ["w", "W"], ["e", "E"], ["r", "R"], ["t", "T"], ["y", "Y"], ["u", "U"], ["i", "I"], ["o", "O"], ["p", "P"], ["[", "["], ["]", "]"], ["\\", "\\", 1.5]],
  [["caps", "caps", 1.8], ["a", "A"], ["s", "S"], ["d", "D"], ["f", "F"], ["g", "G"], ["h", "H"], ["j", "J"], ["k", "K"], ["l", "L"], [";", ";"], ["'", "'"], ["return", "return", 2.2]],
  [["shift", "shift", 2.3], ["z", "Z"], ["x", "X"], ["c", "C"], ["v", "V"], ["b", "B"], ["n", "N"], ["m", "M"], [",", ","], [".", "."], ["?", "/ ?"], ["shift2", "shift", 2.7]],
  [["fn", "fn"], ["ctrl", "ctrl"], ["opt", "opt"], ["cmd", "⌘", 1.3], ["space", "", 5.6], ["cmd2", "⌘", 1.3], ["opt2", "opt"]],
];

/** The review's shortcuts drawn on a keyboard, with the keys that do something lit up. */
export function KeyboardGuide({ onClose }: { onClose: () => void }) {
  const [hover, setHover] = useState<string | null>(null);
  const info = hover ? KEYS[hover] : null;

  const key = ([id, glyph, w = 1]: Key) => {
    const k = KEYS[id];
    return (
      <div
        key={id}
        className={`${styles.key} ${k ? styles[k.group] : ""} ${hover === id ? styles.hot : ""}`}
        style={{ flexGrow: w, flexBasis: 0 }}
        onMouseEnter={() => k && setHover(id)}
        onMouseLeave={() => setHover(null)}
      >
        <span className={styles.glyph}>{glyph}</span>
        {k && <span className={styles.label}>{k.label}</span>}
      </div>
    );
  };

  const arrow = (id: string, glyph: string) => key([id, glyph]);

  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="kbd-title">
        <header className={styles.head}>
          <h2 id="kbd-title">Review with the keyboard</h2>
          <p>Step through photos with the arrows, flip versions with the numbers, tick with Space, and press Return to keep.</p>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className={styles.keyboard} aria-hidden="true">
          {ROWS.slice(0, 4).map((row, i) => (
            <div key={i} className={styles.row}>
              {row.map(key)}
            </div>
          ))}
          <div className={styles.row}>
            {ROWS[4].map(key)}
            <div className={styles.arrows}>
              <div className={styles.arrowTop}>{arrow("up", "▲")}</div>
              <div className={styles.arrowBottom}>
                {arrow("left", "◀")}
                {arrow("down", "▼")}
                {arrow("right", "▶")}
              </div>
            </div>
          </div>
        </div>

        <p className={styles.hint} aria-live="polite">
          {info ? info.text : "Point at a lit key to see what it does."}
        </p>

        <div className={styles.legend}>
          {GROUPS.map(([g, name]) => (
            <div key={g} className={styles.group}>
              <h3>
                <span className={`${styles.dot} ${styles[g]}`} aria-hidden="true" />
                {name}
              </h3>
              <dl>
                {Object.entries(KEYS)
                  .filter(([, k]) => k.group === g)
                  .map(([id, k]) => (
                    <div key={id}>
                      <dt>
                        <kbd>{NAMES[id] ?? id.toUpperCase()}</kbd>
                      </dt>
                      <dd>{k.text}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const NAMES: Record<string, string> = {
  esc: "Esc",
  delete: "⌘ ⌫",
  return: "Return",
  space: "Space",
  left: "←",
  right: "→",
  up: "↑",
  down: "↓",
  "?": "?",
};
