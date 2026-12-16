// Builds latest.json, the manifest the in-app updater reads from the newest
// GitHub release. One universal build serves both Apple Silicon and Intel.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const version = process.argv[2];
const repo = process.env.GITHUB_REPOSITORY ?? "malekandrew/Gradewell";
const bundle = "src-tauri/target/universal-apple-darwin/release/bundle/macos";

const tarball = readdirSync(bundle).find((f) => f.endsWith(".app.tar.gz"));
if (!tarball) throw new Error(`no .app.tar.gz in ${bundle}`);
const signature = readFileSync(join(bundle, `${tarball}.sig`), "utf8").trim();
const url = `https://github.com/${repo}/releases/download/v${version}/${encodeURIComponent(tarball)}`;

const platform = { signature, url };
const manifest = {
  version,
  notes: `See https://github.com/${repo}/releases/tag/v${version}`,
  pub_date: new Date().toISOString(),
  platforms: {
    "darwin-aarch64": platform,
    "darwin-x86_64": platform,
    "darwin-universal": platform,
  },
};
writeFileSync(join(bundle, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`latest.json written for ${version}`);
