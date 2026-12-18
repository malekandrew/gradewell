# Roadmap

Each milestone ships as its own pull request.

| # | Milestone | What it delivers | Status |
| --- | --- | --- | --- |
| 1 | Foundation | Tauri app (Rust core, React UI), brand, setup check, in-app updater, bundled skills, CI, semantic-release DMG releases | Done |
| 2 | Albums | Add a folder as an album, scan photos in place, pair RAW + JPEG, fast thumbnails, select one or all, remember albums | Done |
| 3 | Profiles | Profile picker in the toolbar, "Manage profiles…" editor: natural, vivid, adaptive, black and white, crop on or off, AI masks | Done |
| 4 | Grading engine | Per-photo `.gradewell/<photo>/` workspace, Claude CLI in headless mode with the LightCraft MCP and bundled skills, queue with progress and cancel | Done |
| 5 | Review and Keep | Large review view: instant switching between the original and every version, split, side by side with synced zoom, all versions at once, 100% zoom, Claude's notes, keyboard shortcuts; Keep with every option as a setting (replace, beside, export to folder; RAW handling, remove work files), discard | Done |
| 6 | Settings and polish | Settings window (Claude model, fix pass, Keep, culling, update checks), Mac menu bar and shortcuts, recovery for interrupted and failed grades, first-run tips | In review |
| 7 | Windows and Linux | Find LightCraft and the Claude CLI on each platform, Windows installer and Linux AppImage/deb from the same release, updater entries for each | Later |

## Maybe later

Ideas we'll build only if real use shows a need for them.

- **Several photos at once.** Grading runs one photo at a time, because each run starts
  its own LightCraft MCP server on the same LightCraft library. Grading two at once
  would need LightCraft to confirm that parallel sessions are safe.

- **Check the checks.** Read each photo's `log.jsonl` and confirm that Claude rendered
  the photo before editing and rendered each version after its last change. Mark the
  photo as unchecked if it skipped a step.
- **Independent review.** After grading, a separate short Claude run that sees only the
  original and the exports judges each version and sends failures back for one more fix
  pass. Would be a profile option, since it uses more of the subscription. (Gradewell's
  own measurement in `grade/audit.rs` already sends measurable problems back.)
