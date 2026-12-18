import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { imageSizes } from "../lib/useImages";
import styles from "./Viewer.module.css";

/** One image the viewer can show: a large preview, and the full-size file once zoomed in. */
export interface Layer {
  key: string;
  preview?: string;
  full?: string;
}

/** Zoom ("fit" or image pixels per screen pixel) and the point at the centre, as fractions of the image. */
export interface View {
  zoom: "fit" | number;
  cx: number;
  cy: number;
}

export const FIT: View = { zoom: "fit", cx: 0.5, cy: 0.5 };

interface Props {
  layers: Layer[];
  /** The layer on show. Every layer stays loaded, so switching is instant. */
  active: string;
  view: View;
  onView: (v: View) => void;
  label?: string;
  /** Show only the left part of the viewer, up to this fraction of its width (split view). */
  clip?: number;
  /** Ignore the mouse (a layer stacked on top of another viewer). */
  passive?: boolean;
}

interface Size {
  w: number;
  h: number;
}

/**
 * Shows one of several stacked images at fit size or zoomed in, with drag to
 * pan. Viewers given the same `view` stay in step, for side-by-side compare.
 */
export function Viewer({ layers, active, view, onView, label, clip, passive }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Size>({ w: 0, h: 0 });
  // Natural sizes are shared by URL, learnt as images load.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setArea({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const zoomed = view.zoom !== "fit";
  const dpr = window.devicePixelRatio || 1;

  /** Where a layer's image sits in the viewer, in CSS pixels. */
  const rect = (layer: Layer) => {
    const p = layer.preview ? imageSizes.get(layer.preview) : undefined;
    const f = layer.full ? imageSizes.get(layer.full) : undefined;
    const shape = f ?? p;
    if (!shape || area.w === 0) return null;
    const fit = Math.min(area.w / shape.w, area.h / shape.h);
    const w = view.zoom === "fit" ? shape.w * fit : ((f ?? shape).w * view.zoom) / dpr;
    const h = (w * shape.h) / shape.w;
    const place = (size: number, room: number, c: number) => (size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, room / 2 - c * size)));
    return { left: place(w, area.w, view.cx), top: place(h, area.h, view.cy), w, h };
  };

  const activeLayer = layers.find((l) => l.key === active) ?? layers[0];
  const activeRect = activeLayer ? rect(activeLayer) : null;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !activeRect) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (zoomed && d.moved) onView({ ...view, cx: clamp(d.cx - dx / activeRect.w), cy: clamp(d.cy - dy / activeRect.h) });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || !activeRect || !box.current) return;
    // A click zooms to 100% at that point, or back to fit.
    if (zoomed) return onView(FIT);
    const b = box.current.getBoundingClientRect();
    onView({ zoom: 1, cx: clamp((e.clientX - b.left - activeRect.left) / activeRect.w), cy: clamp((e.clientY - b.top - activeRect.top) / activeRect.h) });
  };

  // Scrolling pans a zoomed image.
  useEffect(() => {
    const el = box.current;
    if (!el || passive) return;
    const onWheel = (e: WheelEvent) => {
      if (!zoomed || !activeRect) return;
      e.preventDefault();
      onView({ ...view, cx: clamp(view.cx + e.deltaX / activeRect.w), cy: clamp(view.cy + e.deltaY / activeRect.h) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomed, activeRect, view, onView, passive]);

  const learn = (url: string) => (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    imageSizes.set(url, { w, h });
    // Another viewer may have learnt the size first; this one still has to place the image.
    rerender();
  };

  return (
    <div
      ref={box}
      className={`${styles.viewer} ${passive ? styles.passive : zoomed ? styles.grab : styles.zoomIn}`}
      style={clip !== undefined ? { clipPath: `inset(0 ${100 - clip * 100}% 0 0)` } : undefined}
      onPointerDown={passive ? undefined : onPointerDown}
      onPointerMove={passive ? undefined : onPointerMove}
      onPointerUp={passive ? undefined : onPointerUp}
      onPointerCancel={() => (drag.current = null)}
    >
      {layers.map((layer) => {
        const r = rect(layer);
        const on = layer.key === active;
        const style = r ? { left: r.left, top: r.top, width: r.w, height: r.h } : undefined;
        return (
          <div key={layer.key} className={styles.layer} style={{ opacity: on ? 1 : 0 }} aria-hidden={!on}>
            {layer.preview && <img src={layer.preview} alt="" draggable={false} decoding="async" style={style} className={r ? undefined : styles.measuring} onLoad={learn(layer.preview)} />}
            {zoomed && layer.full && <img src={layer.full} alt="" draggable={false} decoding="async" style={style} className={r ? undefined : styles.measuring} onLoad={learn(layer.full)} />}
          </div>
        );
      })}
      {activeLayer && !activeLayer.preview && <span className={styles.loading}>Loading…</span>}
      {label && <span className={styles.label}>{label}</span>}
    </div>
  );
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
