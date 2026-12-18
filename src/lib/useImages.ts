import { useEffect, useReducer } from "react";
import { imageUrl, type ImageSize } from "./api";

// Shared by every review, so going back to a photo is instant.
const pending = new Map<string, Promise<string>>();
const resolved = new Map<string, string>();
const failed = new Map<string, string>();
/** Natural sizes of loaded images by URL, so a viewer can place an image before it renders. */
export const imageSizes = new Map<string, { w: number; h: number }>();

function load(path: string, size: ImageSize): Promise<string> {
  const key = `${path}|${size}`;
  let p = pending.get(key);
  if (!p) {
    failed.delete(key);
    p = imageUrl(path, size).then(
      (url) => {
        resolved.set(key, url);
        return url;
      },
      (e) => {
        // Let a failed file be tried again next time.
        pending.delete(key);
        failed.set(key, String(e));
        throw e;
      },
    );
    pending.set(key, p);
  }
  return p;
}

/** Fetches and decodes images ahead of time, such as the next photo's versions. */
export function prefetch(paths: (string | null)[]) {
  for (const path of paths) {
    if (!path) continue;
    void load(path, "preview")
      .then((url) => {
        const img = new Image();
        img.src = url;
        return img.decode().then(() => imageSizes.set(url, { w: img.naturalWidth, h: img.naturalHeight }));
      })
      .catch(() => undefined);
  }
}

export interface Loaded {
  preview?: string;
  full?: string;
  error?: string;
}

/**
 * URLs for a set of files by key: large previews straight away, and the
 * full-size files once `full` is true (when the user zooms in). Files
 * already loaded are returned in the same render, with no blank frame.
 */
export function useImages(paths: Record<string, string | null>, full: boolean): Record<string, Loaded> {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const signature = JSON.stringify(paths);

  useEffect(() => {
    let alive = true;
    const sizes: ImageSize[] = full ? ["preview", "full"] : ["preview"];
    for (const path of Object.values(paths)) {
      if (!path) continue;
      for (const size of sizes) {
        if (resolved.has(`${path}|${size}`)) continue;
        load(path, size).then(
          () => alive && rerender(),
          () => alive && rerender(),
        );
      }
    }
    return () => {
      alive = false;
    };
    // The paths object is rebuilt on every render; its contents are what matter.
  }, [signature, full]);

  const out: Record<string, Loaded> = {};
  for (const [key, path] of Object.entries(paths)) {
    if (!path) continue;
    out[key] = {
      preview: resolved.get(`${path}|preview`),
      full: full ? resolved.get(`${path}|full`) : undefined,
      error: failed.get(`${path}|preview`),
    };
  }
  return out;
}
