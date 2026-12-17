// Writes one version into package.json, tauri.conf.json and Cargo.toml.
// semantic-release calls this in CI before building; the repo itself keeps 0.0.0
// because the git tag is the source of truth.
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version ?? "")) {
  console.error("usage: node scripts/set-version.mjs <semver>");
  process.exit(1);
}

const json = (path, edit) => {
  const data = JSON.parse(readFileSync(path, "utf8"));
  edit(data);
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
};
json("package.json", (d) => (d.version = version));
json("src-tauri/tauri.conf.json", (d) => (d.version = version));

const cargo = "src-tauri/Cargo.toml";
writeFileSync(
  cargo,
  readFileSync(cargo, "utf8").replace(/^version = ".*"$/m, `version = "${version}"`),
);
console.log(`version set to ${version}`);
