import { useCallback, useEffect, useState } from "react";
import { chooseAndAddAlbum, listAlbums, removeAlbum, scanAlbum, type Album, type Photo } from "./api";

const LAST_ALBUM = "gradewell.lastAlbum";

export type PhotosState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; photos: Photo[] }
  | { kind: "error"; message: string };

/** The album list, the open album and its photos. */
export function useAlbums() {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(localStorage.getItem(LAST_ALBUM));
  const [photos, setPhotos] = useState<PhotosState>({ kind: "idle" });
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    void listAlbums().then((list) => {
      setAlbums(list);
      setCurrentId((id) => (id && list.some((a) => a.id === id) ? id : (list[0]?.id ?? null)));
    });
  }, []);

  const rescan = useCallback(async (id: string, quiet = false) => {
    if (!quiet) setPhotos({ kind: "loading" });
    try {
      const list = await scanAlbum(id);
      setPhotos({ kind: "ready", photos: list });
      setCounts((c) => ({ ...c, [id]: list.length }));
    } catch (e) {
      setPhotos({ kind: "error", message: String(e) });
    }
  }, []);

  useEffect(() => {
    if (currentId) {
      localStorage.setItem(LAST_ALBUM, currentId);
      void rescan(currentId);
    } else {
      setPhotos({ kind: "idle" });
    }
  }, [currentId, rescan]);

  // Pick up photos added or removed in Finder when the window comes back.
  useEffect(() => {
    const onFocus = () => currentId && void rescan(currentId, true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [currentId, rescan]);

  const add = useCallback(async () => {
    const album = await chooseAndAddAlbum();
    if (!album) return;
    setAlbums((list) => (list.some((a) => a.id === album.id) ? list : [...list, album]));
    setCurrentId(album.id);
  }, []);

  const remove = useCallback(async (id: string) => {
    await removeAlbum(id);
    setAlbums((list) => {
      const next = list.filter((a) => a.id !== id);
      setCurrentId((cur) => (cur === id ? (next[0]?.id ?? null) : cur));
      return next;
    });
  }, []);

  const current = albums.find((a) => a.id === currentId) ?? null;
  return { albums, current, open: setCurrentId, add, remove, photos, counts, rescan };
}
