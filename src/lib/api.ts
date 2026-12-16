import { invoke, isTauri } from "@tauri-apps/api/core";

export interface AppInfo {
  version: string;
}

/** True when running inside the Tauri shell, false in a plain browser (vite dev/preview). */
export const inApp = isTauri();

export async function appInfo(): Promise<AppInfo> {
  if (!inApp) return { version: "0.0.0-preview" };
  return invoke<AppInfo>("app_info");
}
