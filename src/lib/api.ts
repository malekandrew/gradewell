import { invoke, isTauri } from "@tauri-apps/api/core";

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
