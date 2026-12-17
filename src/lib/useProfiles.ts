import { useCallback, useEffect, useState } from "react";
import { listProfiles, setActiveProfile, type ProfileList } from "./api";

/** The grading profiles and the one chosen in the toolbar. */
export function useProfiles() {
  const [list, setList] = useState<ProfileList | null>(null);

  const reload = useCallback(async () => setList(await listProfiles()), []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const choose = useCallback(async (id: string) => {
    setList((l) => (l ? { ...l, activeId: id } : l));
    await setActiveProfile(id);
  }, []);

  const active = list?.profiles.find((p) => p.id === list.activeId) ?? null;
  return { list, active, choose, reload, setList };
}
