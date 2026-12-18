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
      source/           # copies of the RAW and JPEG that Claude edits
      job.json          # profile used, status, versions, timings
      natural.jpg       # one export per version the profile asks for
      vivid.jpg
      adaptive.jpg
      bw.jpg
      notes.md          # Claude's notes and the main changes
      log.jsonl         # the raw Claude CLI stream, for troubleshooting
```

Keeping a version applies the user's Keep setting; until then the originals are untouched.

## Grading (milestone 4)

The core requirement: Gradewell never applies one fixed look to every photo. Claude
diagnoses each photo (type, subject, purpose, light, problems), grades from that
diagnosis, then renders every version, checks it against the original and fixes what
fails, up to three passes, before exporting. The diagnosis decides what the photo needs
(punch, warmth, contrast, drama) and what it must keep: a portrait protects skin and face
detail, a landscape works on land and sky colour, a dramatic scene keeps its drama, and
the vivid version pushes in the direction that suits the photo, not a fixed recipe. The task in `skills/prompts/grade.md`
spells this loop out, and `job.json` / `notes.md` keep the diagnosis and each check.

Each photo is one headless Claude CLI run on the user's subscription:

```
claude -p "<task built from the profile>" \
  --output-format stream-json --verbose \
  --strict-mcp-config --mcp-config <lightcraft.json> \
  --append-system-prompt-file <bundled skill> \
  --tools "" --allowedTools mcp__lightcraft \
  --permission-mode dontAsk
```

- The task comes from `skills/prompts/grade.md`, filled in with the versions, crop and
  mask choices of the active profile.
- LightCraft's MCP is the only tool Claude gets. It is started on the photo's
  `source/` copies (LightCraft imports that folder and exits if it holds no photos),
  so the originals are never opened for editing.
- Photos are graded one at a time from a queue. The stream is parsed into short steps
  ("Adjusting: white balance", "Exporting natural.jpg") that the album view shows live,
  and Cancel stops the running photo and clears the queue.
- Claude ends with a JSON summary (photo type, versions, notes). Only versions whose
  files exist on disk are recorded in `job.json`. A photo times out after 30 minutes.

## Skills and updates

The grading instructions live in `skills/` and are bundled into the app as resources.
They are versioned in `skills/manifest.json`. Updates arrive with the app: the updater
plugin checks `latest.json` on the newest GitHub release, verifies its signature,
installs the new build and restarts.
