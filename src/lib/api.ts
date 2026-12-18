import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";

export type CheckStatus = "ready" | "warning" | "missing" | "optional";

export interface Check {
  id: "claude" | "lightcraft" | "mcp" | "sam3";
  title: string;
  status: CheckStatus;
  detail: string;
  fix: string | null;
  required: boolean;
}

export interface SetupReport {
  checks: Check[];
  ready: boolean;
}

export interface AppInfo {
  version: string;
  skillsVersion: string | null;
}

/** True when running inside the Tauri shell, false in a plain browser (vite dev/preview). */
export const inApp = isTauri();

export async function runSetupCheck(): Promise<SetupReport> {
  if (!inApp) return previewReport();
  return invoke<SetupReport>("run_setup_check");
}

export async function appInfo(): Promise<AppInfo> {
  if (!inApp) return { version: "0.0.0-preview", skillsVersion: "1.0.0" };
  return invoke<AppInfo>("app_info");
}

/** Sample data so the UI can be developed in a browser without the Rust core. */
function previewReport(): Promise<SetupReport> {
  return new Promise((resolve) =>
    setTimeout(
      () =>
        resolve({
          ready: true,
          checks: [
            { id: "claude", title: "Claude CLI", status: "ready", detail: "Signed in with your Claude subscription · 2.1.300 (Claude Code)", fix: null, required: true },
            { id: "lightcraft", title: "LightCraft", status: "ready", detail: "Installed in /Applications", fix: null, required: true },
            { id: "mcp", title: "LightCraft MCP server", status: "ready", detail: "Connected, 18 tools available", fix: null, required: true },
            { id: "sam3", title: "AI masking model (SAM 3)", status: "optional", detail: "Optional. Without it, sky and subject masks use LightCraft's built-in masks.", fix: null, required: false },
          ],
        }),
      600,
    ),
  );
}

export interface Album {
  id: string;
  name: string;
  path: string;
  addedAt: number;
}

export interface Photo {
  /** The shared file name without extension, such as IMG_4021. */
  id: string;
  raw: string | null;
  image: string | null;
  /** A short label for the files, such as "CR3 + JPG". */
  kind: string;
  /** The last grading job, from the photo's .gradewell folder. */
  job: Job | null;
}

export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export interface Version {
  name: string;
  file: string;
  summary: string;
  changes: string[];
  /** What Claude's own check of the render found, and what it fixed. */
  review: string;
}

/** One thing Gradewell's measurement found in a version. */
export interface Finding {
  kind: string;
  text: string;
}

/** Gradewell's measurement of each version against the original. */
export interface Audit {
  versions: { name: string; findings: Finding[]; fixed: Finding[] }[];
  /** Claude was asked to fix what the first check found. */
  fixPass: boolean;
  note?: string | null;
}

export interface Job {
  photoId: string;
  status: JobStatus;
  versions: Version[];
  /** The type and main subject, as Claude read them. */
  photoType: string;
  /** What Claude saw before editing: purpose, light, problems. */
  diagnosis: string;
  notes: string;
  /** The original file LightCraft graded: the RAW when there is one. */
  gradedFrom?: string | null;
  audit?: Audit | null;
  error: string | null;
  /** Versions the user kept, and where they went. */
  kept: Kept[];
  /** The work copies and versions were deleted after keeping. */
  workRemoved: boolean;
}

export interface Kept {
  version: string;
  /** Where the kept file now is. */
  path: string;
  /** It took the original's place, which moved to Originals/. */
  replaced: boolean;
  at: number;
}

/** A grading progress update from the core. */
export interface GradingProgress {
  albumId: string | null;
  photoId: string | null;
  status: JobStatus | null;
  step: string | null;
  error: string | null;
  done: number;
  total: number;
  running: boolean;
}

export async function listAlbums(): Promise<Album[]> {
  if (!inApp) return preview.albums;
  return invoke<Album[]>("list_albums");
}

/** Opens the folder picker and adds the chosen folder. Returns null if cancelled. */
export async function chooseAndAddAlbum(): Promise<Album | null> {
  if (!inApp) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const path = await open({ directory: true, multiple: false, title: "Choose a folder of photos" });
  if (typeof path !== "string") return null;
  return invoke<Album>("add_album", { path });
}

export async function removeAlbum(id: string): Promise<void> {
  if (!inApp) return;
  return invoke("remove_album", { id });
}

export async function scanAlbum(id: string): Promise<Photo[]> {
  if (!inApp) return preview.photos(id);
  return invoke<Photo[]>("scan_album", { id });
}

/** A URL for the photo's cached thumbnail, or null when there is none (or in a browser preview). */
export async function thumbnailUrl(photo: Photo): Promise<string | null> {
  const src = photo.image ?? photo.raw;
  if (!inApp || !src) return null;
  return convertFileSrc(await invoke<string>("thumbnail", { path: src }));
}

/** Image sizes the core serves: a grid thumbnail, a large preview for the review view, or the full-size file. */
export type ImageSize = "thumb" | "preview" | "full";

/** A URL for a file inside an album at the given size. */
export async function imageUrl(path: string, size: ImageSize): Promise<string> {
  if (!inApp) return previewImage(path, size);
  return convertFileSrc(await invoke<string>("thumbnail", { path, size: size === "full" ? 0 : size === "thumb" ? 640 : 2560 }));
}

const sep = (p: string) => (p.includes("\\") && !p.includes("/") ? "\\" : "/");
const join = (...parts: string[]) => parts.join(sep(parts[0]));
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** The photo's work folder, as the core names it. */
function workDir(album: Album, photoId: string): string {
  const safe = photoId.replace(/[/\\:\0]/g, "_");
  return join(album.path, ".gradewell", safe === "" || safe === "." || safe === ".." ? "_" : safe);
}

/** The file shown as the photo's original: the camera JPEG when there is one, else the RAW. Follows it into Originals/ after a replace. */
export function originalPath(album: Album, photo: Photo): string | null {
  const src = photo.image ?? photo.raw;
  if (!src) return null;
  if (photo.image && photo.job?.kept.some((k) => k.replaced)) return join(album.path, "Originals", baseName(photo.image));
  return src;
}

/** Where a graded version's file is, or null once the work files were removed. */
export function versionPath(album: Album, photo: Photo, version: Version): string | null {
  if (photo.job?.workRemoved) {
    const kept = photo.job.kept.find((k) => k.version === version.name);
    return kept ? kept.path : null;
  }
  return join(workDir(album, photo.id), version.file);
}

/** Display names for versions, in the order they are shown. */
export const VERSION_LABELS: Record<string, string> = { natural: "Natural", vivid: "Vivid", adaptive: "Adaptive", bw: "B&W" };
const ORDER = Object.keys(VERSION_LABELS);
export function sortVersions(versions: Version[]): Version[] {
  const rank = (n: string) => (ORDER.includes(n) ? ORDER.indexOf(n) : ORDER.length);
  return [...versions].sort((a, b) => rank(a.name) - rank(b.name));
}

export type KeepMode = "beside" | "replace" | "folder";

export interface KeepSettings {
  mode: KeepMode;
  /** For "folder": where to export; null means a Graded folder in the album. */
  folder: string | null;
  /** For "replace": also move the RAW file into Originals. */
  moveRaw: boolean;
  /** After keeping, delete the work copies and versions, leaving Claude's notes. */
  removeWork: boolean;
}

export type RejectMode = "trash" | "folder";

export type Model = "default" | "opus" | "sonnet";

export interface Settings {
  grading: {
    /** The Claude model that grades; "default" leaves it to the Claude CLI. */
    model: Model;
    /** Send problems Gradewell measures back to Claude for one fix pass. */
    fixPass: boolean;
  };
  keep: KeepSettings;
  /** Where rejected photos go when culling: the Trash, or a Rejected folder in the album. */
  reject: { mode: RejectMode };
  updates: { checkOnStart: boolean };
}

let previewSettings: Settings = {
  grading: { model: "default", fixPass: true },
  keep: { mode: "beside", folder: null, moveRaw: false, removeWork: false },
  reject: { mode: "trash" },
  updates: { checkOnStart: true },
};

export async function getSettings(): Promise<Settings> {
  if (!inApp) return structuredClone(previewSettings);
  return invoke<Settings>("get_settings");
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  if (!inApp) {
    if (settings.keep.folder !== null && !settings.keep.folder.startsWith("/")) throw new Error("choose the folder to export to");
    previewSettings = structuredClone(settings);
    return structuredClone(settings);
  }
  return invoke<Settings>("save_settings", { settings });
}

/** Opens the folder picker for the export folder. Returns null if cancelled. */
export async function chooseFolder(title: string): Promise<string | null> {
  if (!inApp) return "/Users/you/Pictures/Graded";
  const { open } = await import("@tauri-apps/plugin-dialog");
  const path = await open({ directory: true, multiple: false, title });
  return typeof path === "string" ? path : null;
}

/** One line on what Keep will do, such as "Saved next to the original". */
export function describeKeep(k: KeepSettings): string {
  const what =
    k.mode === "beside"
      ? "Saved next to the original"
      : k.mode === "replace"
        ? k.moveRaw
          ? "Replaces the original; JPEG and RAW move to Originals"
          : "Replaces the original JPEG, which moves to Originals"
        : `Exported to ${k.folder ? baseName(k.folder) : "a Graded folder in the album"}`;
  return k.removeWork ? `${what} · work files removed` : what;
}

/** Keeps the chosen versions as the Keep setting says. Returns the updated job. */
export async function keepVersions(albumId: string, photo: Photo, versions: string[]): Promise<Job> {
  if (!inApp) {
    const k = previewSettings.keep;
    const job = photo.job!;
    const at = Math.floor(Date.now() / 1000);
    const kept = versions.map((v, i) => ({
      version: v,
      path: k.mode === "folder" ? `${k.folder ?? "Graded"}/${photo.id}-${v}.jpg` : k.mode === "replace" && i === 0 ? `${photo.id}.JPG` : `${photo.id}-${v}.jpg`,
      replaced: k.mode === "replace" && i === 0,
      at,
    }));
    return { ...job, kept: [...job.kept.filter((x) => !versions.includes(x.version)), ...kept], workRemoved: k.removeWork };
  }
  return invoke<Job>("keep_versions", { albumId, photoId: photo.id, versions });
}

/** Culling: moves photos (RAW and JPEG) to the Trash or the Rejected folder. */
export async function rejectPhotos(albumId: string, photoIds: string[]): Promise<{ photoId: string; error: string | null }[]> {
  if (!inApp) {
    photoIds.forEach((id) => previewRejected.add(`${albumId}/${id}`));
    return photoIds.map((photoId) => ({ photoId, error: null }));
  }
  return invoke("reject_photos", { albumId, photoIds });
}
const previewRejected = new Set<string>();

/** Throws away a photo's grading work. Originals and kept files stay. */
export async function discardGrading(albumId: string, photoId: string): Promise<void> {
  if (!inApp) return;
  return invoke("discard_grading", { albumId, photoId });
}

/** Sample albums for developing the UI in a browser. */
const preview = {
  albums: [
    { id: "a1", name: "City walk", path: "~/Pictures/City walk", addedAt: 0 },
    { id: "a2", name: "Night streets", path: "~/Pictures/Night streets", addedAt: 0 },
  ] as Album[],
  photos(id: string): Photo[] {
    const n = id === "a1" ? 14 : 6;
    return Array.from({ length: n }, (_, i) => {
      const name = `IMG_${4012 + i * 3}`;
      const image = i % 5 === 4 ? null : `${name}.JPG`;
      return { id: name, raw: `${name}.CR3`, image, kind: image ? "CR3 + JPG" : "CR3", job: i < 4 ? previewJob(name, i) : i === 6 ? previewFailed(name) : null };
    }).filter((p) => !previewRejected.has(`${id}/${p.id}`));
  },
};

export interface Profile {
  /** Empty for a profile that hasn't been saved yet. */
  id: string;
  name: string;
  versions: { natural: boolean; vivid: boolean; adaptive: boolean; bw: boolean };
  crop: boolean;
  aiMasks: boolean;
  /** Add a subtle grain to every version, natural included. */
  grain?: boolean;
}

export interface ProfileList {
  profiles: Profile[];
  activeId: string;
}

/** A one-line summary such as "Natural + vivid + adaptive · crop". */
export function describeProfile(p: Profile): string {
  const names = { natural: "natural", vivid: "vivid", adaptive: "adaptive", bw: "black and white" } as const;
  const v = (Object.keys(names) as (keyof typeof names)[]).filter((k) => p.versions[k]).map((k) => names[k]);
  const versions = v.map((k, i) => (i === 0 ? k[0].toUpperCase() + k.slice(1) : k)).join(" + ");
  return `${versions} · ${p.crop ? "crop" : "no crop"}${p.grain ? " · grain" : ""}`;
}

const previewProfiles: ProfileList = {
  activeId: "full-grade",
  profiles: [
    { id: "colour-only", name: "Colour only", versions: { natural: true, vivid: false, adaptive: false, bw: false }, crop: false, aiMasks: false, grain: false },
    { id: "full-grade", name: "Full grade", versions: { natural: true, vivid: true, adaptive: true, bw: false }, crop: true, aiMasks: true, grain: false },
  ],
};

export async function listProfiles(): Promise<ProfileList> {
  if (!inApp) return structuredClone(previewProfiles);
  return invoke<ProfileList>("list_profiles");
}

export async function setActiveProfile(id: string): Promise<void> {
  if (!inApp) {
    previewProfiles.activeId = id;
    return;
  }
  return invoke("set_active_profile", { id });
}

/** Creates the profile (empty id) or updates it. Rejects with a readable reason. */
export async function saveProfile(profile: Profile): Promise<Profile> {
  if (!inApp) {
    const saved = { ...profile, id: profile.id || profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") };
    const i = previewProfiles.profiles.findIndex((p) => p.id === saved.id);
    if (i >= 0) previewProfiles.profiles[i] = saved;
    else previewProfiles.profiles.push(saved);
    return saved;
  }
  return invoke<Profile>("save_profile", { profile });
}

export async function deleteProfile(id: string): Promise<ProfileList> {
  if (!inApp) {
    previewProfiles.profiles = previewProfiles.profiles.filter((p) => p.id !== id);
    if (previewProfiles.activeId === id) previewProfiles.activeId = previewProfiles.profiles[0].id;
    return structuredClone(previewProfiles);
  }
  return invoke<ProfileList>("delete_profile", { id });
}

export async function gradePhotos(albumId: string, photoIds: string[]): Promise<void> {
  if (!inApp) return previewGrade(albumId, photoIds);
  return invoke("grade_photos", { albumId, photoIds });
}

export async function cancelGrading(): Promise<void> {
  if (!inApp) {
    previewCancelled = true;
    return;
  }
  return invoke("cancel_grading");
}

export async function gradingState(): Promise<GradingProgress> {
  if (!inApp) return { albumId: null, photoId: null, status: null, step: null, error: null, done: 0, total: 0, running: false };
  return invoke<GradingProgress>("grading_state");
}

/** Calls `handler` with every grading update. Returns a function that stops listening. */
export async function onGrading(handler: (p: GradingProgress) => void): Promise<() => void> {
  if (!inApp) {
    previewListeners.add(handler);
    return () => previewListeners.delete(handler);
  }
  const { listen } = await import("@tauri-apps/api/event");
  return listen<GradingProgress>("grading", (e) => handler(e.payload));
}

/** Menu bar items the UI handles. */
export type MenuItem = "settings" | "check-updates" | "add-album" | "refresh" | "keyboard" | "setup" | "tips";

/** Calls `handler` when a menu bar item for the UI is chosen. Returns a function that stops listening. */
export async function onMenu(handler: (item: MenuItem) => void): Promise<() => void> {
  if (!inApp) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<MenuItem>("menu", (e) => handler(e.payload));
}

// A simulated grading run for the browser preview.
const previewListeners = new Set<(p: GradingProgress) => void>();
let previewCancelled = false;
async function previewGrade(albumId: string, photoIds: string[]) {
  previewCancelled = false;
  const send = (p: Partial<GradingProgress>) =>
    previewListeners.forEach((l) => l({ albumId, photoId: null, status: null, step: null, error: null, done: 0, total: photoIds.length, running: true, ...p }));
  photoIds.forEach((photoId) => send({ photoId, status: "queued" }));
  const steps = ["Looking at the photo", "Adjusting: white balance", "Adding masks", "Exporting natural.jpg"];
  for (const [i, photoId] of photoIds.entries()) {
    for (const step of steps) {
      if (previewCancelled) return send({ running: false, done: i });
      send({ photoId, status: "running", step, done: i });
      await new Promise((r) => setTimeout(r, 700));
    }
    send({ photoId, status: "done", done: i + 1 });
  }
  send({ running: false, done: photoIds.length });
}

/** A finished grading job for the browser preview. */
function previewJob(photoId: string, i: number): Job {
  const v = (name: string, summary: string, changes: string[], review: string): Version => ({ name, file: `${name}.jpg`, summary, changes, review });
  const versions = [
    v("natural", "Clean and true to the scene, a little brighter than the camera file", ["Exposure +0.30", "Highlights −35, whites +18", "Vibrance +15"], "Checked against the original: whites reach white, the coat keeps its texture."),
    v("vivid", "Deeper contrast and richer colour, sky darkened", ["Contrast +25", "Blue luminance −20", "Clarity +12 on the buildings"], "First pass pushed the sky too dark; eased it back by a third."),
    v("adaptive", "Warm faded film look that suits the late light", ["Black point lifted", "Shadows teal 210 / highlights amber 45", "Grain 18"], "Skin stayed warm; vignette reduced after the first render."),
  ];
  if (i % 2 === 1) versions.push(v("bw", "Black and white with bright skin and a deep sky", ["B&W mix: orange +20, blue −30", "Contrast curve"], "Faces read clearly; no halos along the rooftops."));
  return {
    photoId,
    status: "done",
    versions,
    photoType: i % 2 ? "Street portrait, one person, late afternoon" : "Cityscape at golden hour",
    diagnosis: "Low sun from the left, slightly underexposed, mild green cast in the shadows. The subject sits on the right third; the sky is close to clipping.",
    notes: "Kept the original crop.",
    gradedFrom: `${photoId}.CR3`,
    audit: {
      fixPass: i === 1,
      versions: versions.map((x) => ({
        name: x.name,
        findings: i === 1 && x.name === "adaptive" ? [{ kind: "skinDark", text: "Skin is darker than in the natural version: 48% brightness, against 58%." }] : [],
        fixed: i === 1 && x.name === "natural" ? [{ kind: "greyWhites", text: "Whites went grey: the brightest areas peak at 84% brightness, against 100% in the original." }] : [],
      })),
    },
    error: null,
    kept: i === 2 ? [{ version: "natural", path: `${photoId}-natural.jpg`, replaced: false, at: 0 }] : [],
    workRemoved: false,
  };
}

function previewFailed(photoId: string): Job {
  return { photoId, status: "failed", versions: [], photoType: "", diagnosis: "", notes: "", error: "Grading stopped when Gradewell closed. Grade it again to finish.", kept: [], workRemoved: false };
}

/** Each version's look, as a canvas filter, for the browser preview's stand-in images. */
const PREVIEW_LOOKS: Record<string, string> = {
  original: "brightness(0.9) contrast(0.92) saturate(0.85)",
  natural: "none",
  vivid: "contrast(1.25) saturate(1.45)",
  adaptive: "sepia(0.35) contrast(0.9) brightness(1.05) hue-rotate(-8deg)",
  bw: "grayscale(1) contrast(1.2)",
};
const previewCache = new Map<string, string>();

/** Draws a stand-in "photo" so the review view can be tried in a browser. */
function previewImage(path: string, size: ImageSize): string {
  const name = baseName(path).replace(/\.[^.]+$/, "");
  const key = `${path}|${size}`;
  const hit = previewCache.get(key);
  if (hit) return hit;
  const look = PREVIEW_LOOKS[name] ?? PREVIEW_LOOKS.original;
  const photo = path.match(/IMG_(\d+)/)?.[1] ?? "1";
  const seed = Number(photo) % 7;
  const [w, h] = size === "full" ? [3000, 2000] : size === "thumb" ? [480, 320] : [1500, 1000];
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.filter = look;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, ["#3c5a78", "#24344a", "#6a7f94"][seed % 3]);
  sky.addColorStop(0.55, ["#c9a27a", "#e0a060", "#b9b2a6"][seed % 3]);
  sky.addColorStop(1, "#3a3028");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#f3d9a0";
  g.beginPath();
  g.arc(w * (0.2 + seed * 0.08), h * 0.38, h * 0.07, 0, Math.PI * 2);
  g.fill();
  for (let b = 0; b < 14; b++) {
    const bw = w / 14;
    const bh = h * (0.25 + (((b * 37 + seed * 11) % 10) / 10) * 0.35);
    g.fillStyle = b % 2 ? "#2a2c33" : "#3b3a3f";
    g.fillRect(b * bw, h - bh, bw * 0.92, bh);
    g.fillStyle = "#e8c27a";
    for (let y = h - bh + h * 0.03; y < h - h * 0.05; y += h * 0.05) for (let x = b * bw + bw * 0.15; x < b * bw + bw * 0.8; x += bw * 0.25) g.fillRect(x, y, bw * 0.08, h * 0.02);
  }
  g.fillStyle = "#b5523a";
  g.fillRect(w * 0.62, h * 0.55, w * 0.06, h * 0.3);
  g.fillStyle = "#d9a782";
  g.beginPath();
  g.arc(w * 0.65, h * 0.51, h * 0.045, 0, Math.PI * 2);
  g.fill();
  g.filter = "none";
  g.fillStyle = "rgba(255,255,255,.85)";
  g.font = `${Math.round(h * 0.04)}px sans-serif`;
  g.fillText(`${name} · ${size}`, w * 0.03, h * 0.07);
  const url = c.toDataURL("image/jpeg", 0.85);
  previewCache.set(key, url);
  return url;
}

/**
 * Where a photo is in the album's workflow: still to grade (never graded,
 * failed, discarded or grading now), graded but still to review, or graded
 * for good (a version was kept).
 */
export type Stage = "toGrade" | "toReview" | "graded";

export function stageOf(photo: Photo, live?: JobStatus): Stage {
  if (live === "queued" || live === "running") return "toGrade";
  const job = photo.job;
  if (job?.status !== "done" || job.versions.length === 0) return "toGrade";
  return job.kept.length > 0 ? "graded" : "toReview";
}
