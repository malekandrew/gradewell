# Architecture

Gradewell is a [Tauri 2](https://tauri.app) app: a Rust core that does all the work
and a React + TypeScript UI that calls it through Tauri commands.

## Setup check

On launch the core checks, without changing anything:

1. **Claude CLI.** Looks for `claude` in the usual install locations and in the login
   shell's `PATH` (apps opened from Finder don't inherit it), then runs
   `claude auth status`. `authMethod` of `claude.ai` or `oauth_token` means the
   subscription is used; an API key is flagged because it bills the API.
2. **LightCraft.** Looks for `LightCraft.app` in `/Applications` and `~/Applications`
   and for its `Contents/MacOS/lightcraft-cli`.
3. **LightCraft MCP.** Starts `lightcraft-cli mcp <scratch folder>`, performs the MCP
   `initialize` handshake over stdio and counts the tools from `tools/list`.
4. **SAM 3.** Optional and informational for now.

## Albums and the work folder (milestone 2+)

An album is a folder on disk. Gradewell never imports or moves photos. While grading,
everything it makes goes under a hidden folder next to the photos:

```
My Album/
  IMG_4021.CR3
  IMG_4021.JPG
  .gradewell/
    IMG_4021/
      job.json          # profile used, status, timings
      natural.jpg
      strong.jpg
      adaptive.jpg
      notes.md          # Claude's notes and the main changes
      settings/*.json   # LightCraft develop settings for each version
```

Keeping a version applies the user's Keep setting; until then the originals are untouched.

## Grading (milestone 4)

Each photo is one headless Claude CLI run on the user's subscription:

```
claude -p "<task built from the profile>" \
  --output-format stream-json --verbose \
  --strict-mcp-config --mcp-config <lightcraft.json> \
  --append-system-prompt-file <bundled skill> \
  --allowedTools "mcp__lightcraft__*" \
  --permission-mode dontAsk
```

The stream is parsed for progress and shown on the photo's tile.

## Skills and updates

The grading instructions live in `skills/` and are bundled into the app as resources.
They are versioned in `skills/manifest.json`. Updates arrive with the app: the updater
plugin checks `latest.json` on the newest GitHub release, verifies its signature,
installs the new build and restarts.
