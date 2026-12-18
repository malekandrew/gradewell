import { useCallback, useEffect, useState } from "react";

const STORE = "gradewell.picks";

/** Picked versions by album, then photo: what the user ticked to keep but hasn't kept yet. */
export type Picks = Record<string, Record<string, string[]>>;

function load(): Picks {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Picks;
  } catch {
    return {};
  }
}

/**
 * The versions ticked to keep, remembered across photos, albums and restarts
 * until they are kept, so a whole album can be reviewed first and kept in
 * one go.
 */
export function usePicks() {
  const [picks, setPicks] = useState<Picks>(load);
  useEffect(() => localStorage.setItem(STORE, JSON.stringify(picks)), [picks]);

  const set = useCallback((albumId: string, photoId: string, versions: string[]) => {
    setPicks((all) => {
      const album = { ...all[albumId] };
      if (versions.length > 0) album[photoId] = versions;
      else delete album[photoId];
      return { ...all, [albumId]: album };
    });
  }, []);

  const toggle = useCallback((albumId: string, photoId: string, version: string) => {
    setPicks((all) => {
      const album = { ...all[albumId] };
      const cur = album[photoId] ?? [];
      const next = cur.includes(version) ? cur.filter((v) => v !== version) : [...cur, version];
      if (next.length > 0) album[photoId] = next;
      else delete album[photoId];
      return { ...all, [albumId]: album };
    });
  }, []);

  const clear = useCallback((albumId: string, photoIds: string[]) => {
    setPicks((all) => {
      const album = { ...all[albumId] };
      for (const id of photoIds) delete album[id];
      return { ...all, [albumId]: album };
    });
  }, []);

  return { picks, set, toggle, clear };
}

export type PicksApi = ReturnType<typeof usePicks>;
