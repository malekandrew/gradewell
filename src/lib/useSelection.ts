import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Selection for a list of ids: click toggles one, Shift-click selects the
 * range from the last clicked item, and select all / none. Ids that leave
 * the list (a photo deleted in Finder) drop out of the selection.
 */
export function useSelection(ids: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<number | null>(null);

  useEffect(() => {
    setSelected((cur) => {
      const keep = new Set(ids.filter((id) => cur.has(id)));
      return keep.size === cur.size ? cur : keep;
    });
  }, [ids]);

  const toggle = useCallback(
    (index: number, range: boolean) => {
      // Read the anchor now: the updater below may run after it changes.
      const from0 = anchor.current;
      setSelected((cur) => {
        const next = new Set(cur);
        if (range && from0 !== null) {
          const [from, to] = [Math.min(from0, index), Math.max(from0, index)];
          for (let i = from; i <= to; i++) next.add(ids[i]);
        } else if (next.has(ids[index])) {
          next.delete(ids[index]);
        } else {
          next.add(ids[index]);
        }
        return next;
      });
      anchor.current = index;
    },
    [ids],
  );

  const selectAll = useCallback(() => setSelected(new Set(ids)), [ids]);
  const clear = useCallback(() => {
    setSelected(new Set());
    anchor.current = null;
  }, []);

  return { selected, toggle, selectAll, clear, allSelected: ids.length > 0 && selected.size === ids.length };
}
