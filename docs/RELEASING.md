# Releasing

Releases are automatic once set up. Every push to `main` runs
[`release.yml`](../.github/workflows/release.yml), which runs semantic-release. If the
commits since the last tag include a `fix` or `feat`, it:

1. picks the next version from the commit messages,
2. builds a universal (Apple Silicon + Intel) `Gradewell.app` and DMG,
3. signs the updater bundle, writes `latest.json`, and
4. publishes a GitHub release `vX.Y.Z` with the DMG, the updater bundle, its signature
   and `latest.json`.

The app's updater reads
`https://github.com/malekandrew/Gradewell/releases/latest/download/latest.json`.

## One-time setup

1. **Create the updater signing key** on your Mac and keep the private key safe. If it is
   lost, installed copies can't verify updates anymore.

   ```sh
   npx tauri signer generate -w ~/.tauri/gradewell.key
   ```

2. **Add secrets** in the repository's Settings › Secrets and variables › Actions:
   - `TAURI_SIGNING_PRIVATE_KEY`: the contents of `~/.tauri/gradewell.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: its password (leave unset if none)

3. **Put the public key in the app**: paste the contents of `~/.tauri/gradewell.key.pub`
   into `plugins.updater.pubkey` in `src-tauri/tauri.conf.json` and commit it.

4. **Turn releases on**: add the repository variable `RELEASES_ENABLED` = `true`.

## Optional: notarized builds

Without an Apple Developer ID the app is ad-hoc signed, and macOS asks users to
right-click › Open the first time. With a Developer ID ($99/year), add these secrets and
releases are signed and notarized automatically: `APPLE_CERTIFICATE` (base64 .p12),
`APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`
(app-specific password) and `APPLE_TEAM_ID`.
