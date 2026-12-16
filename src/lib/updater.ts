import { useCallback, useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { inApp } from "./api";

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "none" }
  | { kind: "available"; version: string; notes?: string }
  | { kind: "downloading"; version: string; percent: number | null }
  | { kind: "error"; message: string };

/**
 * Checks GitHub Releases for a newer signed build. New builds also carry the
 * newest bundled grading skills, so this is how skills update over the air.
 */
export function useUpdater({ checkOnStart = true } = {}) {
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const [update, setUpdate] = useState<Update | null>(null);

  const checkNow = useCallback(async () => {
    if (!inApp) return;
    setState({ kind: "checking" });
    try {
      const u = await check();
      setUpdate(u);
      setState(u ? { kind: "available", version: u.version, notes: u.body ?? undefined } : { kind: "none" });
    } catch (e) {
      setState({ kind: "error", message: String(e) });
    }
  }, []);

  const install = useCallback(async () => {
    if (!update) return;
    let total = 0;
    let done = 0;
    setState({ kind: "downloading", version: update.version, percent: null });
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") {
          done += ev.data.chunkLength;
          setState({ kind: "downloading", version: update.version, percent: total ? Math.round((done / total) * 100) : null });
        }
      });
      await relaunch();
    } catch (e) {
      setState({ kind: "error", message: String(e) });
    }
  }, [update]);

  useEffect(() => {
    if (checkOnStart) void checkNow();
  }, [checkOnStart, checkNow]);

  return { state, checkNow, install };
}
