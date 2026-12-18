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

export interface Job {
  photoId: string;
  status: JobStatus;
  versions: Version[];
  /** The type and main subject, as Claude read them. */
  photoType: string;
  /** What Claude saw before editing: purpose, light, problems. */
  diagnosis: string;
  notes: string;
  error: string | null;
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
      return { id: name, raw: `${name}.CR3`, image: i % 5 === 4 ? null : `${name}.JPG`, kind: i % 5 === 4 ? "CR3" : "CR3 + JPG", job: null };
    });
  },
};

export interface Profile {
  /** Empty for a profile that hasn't been saved yet. */
  id: string;
  name: string;
  versions: { natural: boolean; strong: boolean; adaptive: boolean; bw: boolean };
  crop: boolean;
  aiMasks: boolean;
}

export interface ProfileList {
  profiles: Profile[];
  activeId: string;
}

/** A one-line summary such as "Natural + strong + adaptive · crop". */
export function describeProfile(p: Profile): string {
  const names = { natural: "natural", strong: "strong", adaptive: "adaptive", bw: "black and white" } as const;
  const v = (Object.keys(names) as (keyof typeof names)[]).filter((k) => p.versions[k]).map((k) => names[k]);
  const versions = v.map((k, i) => (i === 0 ? k[0].toUpperCase() + k.slice(1) : k)).join(" + ");
  return `${versions} · ${p.crop ? "crop" : "no crop"}`;
}

const previewProfiles: ProfileList = {
  activeId: "full-grade",
  profiles: [
    { id: "colour-only", name: "Colour only", versions: { natural: true, strong: false, adaptive: false, bw: false }, crop: false, aiMasks: false },
    { id: "full-grade", name: "Full grade", versions: { natural: true, strong: true, adaptive: true, bw: false }, crop: true, aiMasks: true },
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
