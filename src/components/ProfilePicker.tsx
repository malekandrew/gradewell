import { useEffect, useRef, useState } from "react";
import { describeProfile, type ProfileList } from "../lib/api";
import styles from "./ProfilePicker.module.css";

interface Props {
  list: ProfileList | null;
  onChoose: (id: string) => void;
  onManage: () => void;
}

/** The toolbar's profile menu: pick the profile to grade with, or manage them. */
export function ProfilePicker({ list, onChoose, onManage }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const active = list?.profiles.find((p) => p.id === list.activeId);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className={styles.root} ref={root}>
      <button
        type="button"
        className={`btn ${styles.trigger} ${open ? styles.open : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        disabled={!list}
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="10" cy="17" r="2" />
        </svg>
        <span className={styles.label}>Profile</span>
        <span className={styles.name}>{active?.name ?? "…"}</span>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 10l5 5 5-5" />
        </svg>
      </button>
      {open && list && (
        <div role="menu" className={styles.menu}>
          {list.profiles.map((p) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={p.id === list.activeId}
              key={p.id}
              className={`${styles.item} ${p.id === list.activeId ? styles.current : ""}`}
              onClick={() => {
                onChoose(p.id);
                setOpen(false);
              }}
            >
              <span className={styles.tick} aria-hidden="true">
                {p.id === list.activeId && (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className={styles.text}>
                <span className={styles.itemName}>{p.name}</span>
                <span className={styles.itemSub}>{describeProfile(p)}</span>
              </span>
            </button>
          ))}
          <div className={styles.sep} />
          <button
            type="button"
            role="menuitem"
            className={`${styles.item} ${styles.manage}`}
            onClick={() => {
              setOpen(false);
              onManage();
            }}
          >
            <span className={styles.tick} aria-hidden="true" />
            Manage profiles…
          </button>
        </div>
      )}
    </div>
  );
}
