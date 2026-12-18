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

## Culling

In the album, the arrow keys move an outline over the grid, Space opens a quick large
look (arrows step through, Z zooms), G marks a photo to grade and X to reject. Marks are
kept in local storage per album until applied. Apply confirms, then rejects (`reject.rs`:
the RAW and JPEG go to the Trash via macOS's `trash` tool, or into a `Rejected` folder in
the album, as `settings.json` says; the photo's work folder is removed) and queues the
marked photos for grading. Nothing is deleted outright.

## Review and Keep (milestone 5)

The review view shows one graded photo large, with its original and every version.
Images come from the `thumbnail` command at three sizes: 640 px for the grid, 2560 px
previews for the review view, and the full-size file once the user zooms in (JPEGs are
served as they are; RAW and HEIC go through `sips`). All are cached in the app's cache
folder, never in the album. Album folders, their `Originals` and `Graded` folders and
their `.gradewell` folder are added to the asset protocol scope at launch and when an
album is added.

Every version of the photo is loaded and stacked in the view, and only the one on show
is visible, so switching is instant with no transition. The photos either side are
loaded ahead of time. Layouts: single, split with a divider, side by side (both sides
share one zoom and pan), and all versions at once.

Every photo has a stage: **to grade** (never graded, failed, discarded, or grading now),
**to review** (versions made, nothing kept) or **graded** (a version was kept). The
album has a tab for each with counts. Review and the keep summary work on the photos to
review; once a version is kept the photo moves to Graded.

Space ticks the version on show. Ticks are stored in the app's local storage by album
and photo until kept, so a whole album can be reviewed over several sessions. The keep
summary lists every ticked photo, takes the Keep choices (saved to `settings.json`) and
what to do with graded photos that have nothing ticked (leave or discard), then calls
`keep_versions` photo by photo.

Keep follows `settings.json` (`keep.rs`):

- **Beside** (default): copies the version next to the original as `IMG_4021-natural.jpg`.
- **Replace**: moves the original JPEG (and the RAW, if chosen) into `Originals/`, and the
  first kept version takes the original's name. Others are saved beside it.
- **Folder**: copies into the chosen folder, or `Graded/` inside the album.

Names never overwrite: a taken name gets " 2", " 3". With "remove work files" on, the
`source/` copies, version files and log are deleted after keeping; `job.json` and
`notes.md` stay. `job.json` records what was kept and where. Discard deletes the photo's
`.gradewell/<photo>/` folder only; originals and kept files stay.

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
- Claude ends with a JSON summary (photo type, whether people are in the frame,
  versions, notes). Only versions whose files exist on disk are recorded in
  `job.json`. A photo times out after 30 minutes.

### What LightCraft gets

`source/` holds one clone: the RAW when the photo has one, otherwise its JPEG. LightCraft
imports everything in that folder, so any other file left from an earlier grade is
removed first. `job.json` records it as `gradedFrom`, and the review shows it.

### Order of work

`grade.md` follows a retoucher's order: read the photo (including 100% crops of the
brightest and darkest areas, to see which hold detail), technical base, recovery only
where detail exists, tone, colour and skin, clean local work, finishing. That finished
grade is natural; vivid, adaptive and black and white start from its saved settings
and add their look on top. Every version passes Claude's check (face crops against the
original, whites, shadows, a 100% crop, visible masks) before export.

Adaptive picks its look from the photo's own cues (colours, light, time of day,
weather, mood) by matching them against the look families in
`skills/prompts/looks.md`, each listed with the scenes it suits. Gradewell lists them in
an order seeded by the photo id (`prompt::looks_for`), so no family gets the first slot
every time; the version's summary names the family and the cues that chose it. Vivid
keeps natural's skin hue, saturation and brightness and the subject's dark detail, and
the measured check holds it closer (skin hue within 6°, saturation within 20% of
natural).

### Gradewell's measurement (`grade/audit.rs`)

After the run, Gradewell measures each export at 1024 px against the camera's own file
(its JPEG, or a `sips` preview of the RAW for RAW-only shots):

| Finding | Rule |
| --- | --- |
| `clipping` | more of the frame blown to white (luma ≥ 250): +1 point and 1.5× the original |
| `greyWhites` | original whites peak at ≥ 245 (99.5th percentile) but the version's at < 230 (< 215 for adaptive) |
| `crushed` | more of the frame crushed to black (luma ≤ 4): +3 points and 2× the original |
| `darker`, `flatter` | natural only: mean luma 12+ levels lower, or 15% less contrast |
| `skinHue`, `skinPale`, `skinHot`, `skinDark` | with people in the frame, skin pixels (YCbCr range, ≥ 1% of the frame) compared at the same positions: looks against natural, natural against the original when uncropped; black and white skipped |

If anything is found, the findings are sent back with `skills/prompts/fix.md` in one
more run that resumes the same Claude session (`--resume <session id>`), so Claude still
has its diagnosis and saved settings. The exports are measured again, and `job.json`
keeps an `audit` with what was fixed and what is still flagged (Claude may keep a
finding it chose on purpose and say why in the version's review).

## Settings, menus and recovery (milestone 6)

- `settings.json` holds `grading` (`model`: `default`, `opus` or `sonnet`, passed to the
  CLI as `--model`; `fixPass`: send measured problems back to Claude), `keep`, `reject`
  and `updates` (`checkOnStart`). Missing fields take their defaults, so older files
  load. The Settings window (⌘, or the sidebar button) saves on every change.
- `menu.rs` builds the Mac menu bar. Items the web UI handles (Settings, Check for
  Updates, Add Album, Refresh, Keyboard Shortcuts, Getting Started, Setup Check) reach it
  as a `menu` event; the GitHub links open in the browser from Rust.
- `scan_album` marks photos whose `job.json` says queued or grading, but that the queue
  doesn't hold, as failed ("Grading stopped when Gradewell closed"). The album view
  shows failed photos in a strip with Try again, plus Open setup check when the error
  is a sign-in or missing-tool problem.
- First-run tips show once per install in the album view (`gradewell.tipsSeen`);
  Help › Getting Started shows them again.

## Skills and updates

The grading instructions live in `skills/` and are bundled into the app as resources.
They are versioned in `skills/manifest.json`. Updates arrive with the app: the updater
plugin checks `latest.json` on the newest GitHub release, verifies its signature,
installs the new build and restarts.
