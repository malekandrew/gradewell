import { useCallback, useEffect, useState } from "react";
import { runSetupCheck, type Check, type SetupReport } from "../lib/api";
import { Logo } from "../components/Logo";
import { StatusPill } from "../components/StatusPill";
import { UpdateBanner } from "../components/UpdateBanner";
import type { UpdateState } from "../lib/updater";
import styles from "./SetupCheck.module.css";

const PLACEHOLDER: Pick<Check, "id" | "title">[] = [
  { id: "claude", title: "Claude CLI" },
  { id: "lightcraft", title: "LightCraft" },
  { id: "mcp", title: "LightCraft MCP server" },
  { id: "sam3", title: "AI masking model (SAM 3)" },
];

interface Props {
  onContinue: () => void;
  /** Offered here too: a newer build may be what fixes a failing check. */
  update: UpdateState;
  onInstallUpdate: () => void;
}

export function SetupCheck({ onContinue, update, onInstallUpdate }: Props) {
  const [report, setReport] = useState<SetupReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const run = useCallback(async () => {
    setRunning(true);
    setError(null);
    try {
      setReport(await runSetupCheck());
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  const readyCount = report?.checks.filter((c) => c.status === "ready").length ?? 0;
  const total = report?.checks.length ?? PLACEHOLDER.length;

  return (
    <div className={styles.page}>
      <div className="titlebar" data-tauri-drag-region />
      <div className={styles.center}>
        <div className={styles.column}>
          <header className={styles.hero}>
            <Logo size={64} wordmark={false} />
            <h1>Welcome to Gradewell</h1>
            <p>Gradewell uses your Claude subscription through the Claude CLI on this Mac. No account to make and no API key.</p>
          </header>

          <UpdateBanner state={update} onInstall={onInstallUpdate} />

          <section className={styles.card} aria-labelledby="setup-title" aria-busy={running}>
            <div className={styles.cardHead}>
              <h2 id="setup-title">Setup check</h2>
              <span>{running ? "Checking…" : `${readyCount} of ${total} ready`}</span>
            </div>
            {(report?.checks ?? PLACEHOLDER).map((c) => {
              const check = "status" in c ? (c as Check) : null;
              const status = running || !check ? "checking" : check.status;
              return (
                <div className={styles.row} key={c.id}>
                  <span className={`dot dot-${status}`} aria-hidden="true" />
                  <div className={styles.rowText}>
                    <span className={styles.rowTitle}>{c.title}</span>
                    <span className={styles.rowDetail}>{check?.detail ?? "…"}</span>
                    {check?.fix && check.status !== "ready" && <span className={styles.rowFix}>{check.fix}</span>}
                  </div>
                  <StatusPill status={status} />
                </div>
              );
            })}
          </section>

          {error && <p className={styles.error}>The check could not run: {error}</p>}

          <div className={styles.actions}>
            <button type="button" className="btn" onClick={run} disabled={running}>
              Run check again
            </button>
            <button type="button" className="btn btn-primary" onClick={onContinue} disabled={running || !report?.ready}>
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
