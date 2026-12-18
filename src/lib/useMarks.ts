import { useCallback, useEffect, useState } from "react";

const STORE = "gradewell.marks";

/** A culling mark: grade this photo, or reject it (it leaves the album). */
export type Mark = "grade" | "reject";

/** Marks by album, then photo, remembered until they are applied. */
export type Marks = Record<string, Record<string, Mark>>;

function load(): Marks {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Marks;
  } catch {
    return {};
  }
}

/** Culling marks, so a shoot can be gone through first and applied in one go. */
export function useMarks() {
  const [marks, setMarks] = useState<Marks>(load);
  useEffect(() => localStorage.setItem(STORE, JSON.stringify(marks)), [marks]);

  /** Sets `mark` on the photos, or clears it from all of them if they all have it already. */
  const toggle = useCallback((albumId: string, photoIds: string[], mark: Mark | null) => {
    setMarks((all) => {
      const album = { ...all[albumId] };
      const clear = mark === null || photoIds.every((id) => album[id] === mark);
      for (const id of photoIds) {
        if (clear) delete album[id];
        else album[id] = mark!;
      }
      return { ...all, [albumId]: album };
    });
  }, []);

  const clear = useCallback((albumId: string, photoIds: string[]) => {
    setMarks((all) => {
      const album = { ...all[albumId] };
      for (const id of photoIds) delete album[id];
      return { ...all, [albumId]: album };
    });
  }, []);

  return { marks, toggle, clear };
}
