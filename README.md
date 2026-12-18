<p align="center"><img src="assets/icon.svg" width="112" alt="Gradewell logo"></p>

<h1 align="center">Gradewell</h1>

<p align="center">Photo grading that looks at each photo first. No presets.</p>

---

Gradewell is a small macOS app that grades whole folders of photos in LightCraft. It
doesn't stamp the same preset on every shot. Claude looks at each photo, works out what
it is and what it's for, grades it to suit, and then checks its own result before you
see it.

## Why not just use presets?

A preset does the same thing to every photo, whatever is in it. The same warm look that
flatters a sunset turns skin orange in a portrait and makes food look strange. A
preset can't tell a dark coat from a dark sky.

Gradewell grades each photo by itself:

1. **It looks first.** Before any slider moves, Claude reads the photo: whether it's a
   portrait, a street scene, food, a landscape or a product, where the subject is, what
   the light is doing and what's wrong with it. Each photo gets a goal of its own: a
   portrait should flatter the person, food should look appetizing, a product should
   keep its true colour and a landscape should have depth.
2. **It grades from what it saw.** Claude decides what each photo needs: more punch
   or more warmth, more contrast or gentler light, and what must not be lost. Every
   adjustment comes from that:
   - **Portraits:** skin tones and face detail come first. Faces stay healthy and
     detailed, never crushed into shadow, and every other change is judged by what it
     does to the face.
   - **Landscapes:** with no skin to protect, the work goes into the land and sky:
     their colours, depth and separation.
   - **Dramatic shots:** hard light, storms and deep shadows stay dramatic. Gradewell
     leans into the drama instead of flattening it into an evenly lit file.
   - **Soft scenes:** gentle light stays gentle, without punch the photo doesn't want.
   - **Food and products:** colours stay true and appetizing, never filtered.
3. **It grades the way a retoucher does.** When you shot RAW + JPEG, only the RAW goes
   into LightCraft, so the full sensor range is there to work with (the JPEG is used
   only for JPEG-only shots). Claude builds a clean technical base first (lens, white
   balance, exposure), recovers highlights and shadows only where they still hold
   detail (a blown white sky stays clean white instead of turning grey), then shapes
   tone, colour and skin, adds local work only where a clean mask allows, and puts any
   creative look on last, on top of the finished natural grade.
4. **It checks its own work, then Gradewell measures it.** After every version, the
   creative ones included, Claude compares face crops with the original (and fixes skin
   with a colour-range mask if a look shifted it), checks whites, shadows, masks, and
   sharpness and grain at 100%, and fixes what fails. Then Gradewell itself measures
   every export against the camera's file: blown highlights, whites gone grey, crushed
   shadows, a darker or flatter natural version, and skin colour shifts. Anything it
   finds goes back to Claude for one fix pass, and the review shows what passed, what
   was fixed and anything still flagged.
5. **It picks a creative look for each photo.** Besides a clean natural version and a
   punchy vivid one, you can ask for an adaptive version: a colour "filter" chosen the
   way a photographer picks a film stock, then tuned to the photo. A sunny autumn street
   portrait might get a warm, faded matte film look with gold highlights and fine grain.
   A rainy night street might get a cool cinematic grade. The look family and every
   setting come from that photo, so you won't get the same filter every time. Claude
   writes down which look it chose and why. Black and white is a separate version,
   also tuned to each photo. Natural stays clean; the other versions get a light, fine
   grain tuned to their look, and a profile switch adds subtle grain to every version.

For every photo you get the versions plus Claude's notes: what it saw, what it changed,
and what its check found and fixed.

## What else it does

- **No account and no API key.** Gradewell runs the Claude CLI on your Mac, so grading
  uses your own Claude subscription.
- **Nothing is imported.** An album is just a folder. Gradewell reads the photos where
  they are and keeps its work in a hidden `.gradewell` folder beside them, one subfolder
  per photo. Your originals are never edited.
- **Profiles.** Choose which versions to make (natural, vivid, adaptive, black and white), whether
  cropping is allowed and whether AI masks are used, and save that as a profile.
- **Cull first.** Step through a shoot with the arrow keys, press Space for a large
  look, G to grade the keepers and X to reject repeats. Apply grades the marked photos
  and moves the rejected ones to the Trash (or a Rejected folder).
- **Review before you keep.** Look at each photo large and flip between the original and
  every version instantly with the number keys (1 is the original). Compare with a split
  divider, side by side at 100% zoom, or all versions at once, with Claude's notes on
  what it saw and changed beside the photo.
- **Tick as you go, keep in one go.** Press Space to tick the versions you like while
  you step through the album, then keep everything from one summary screen, where you
  also choose where the photos go.
- **Always know what's left.** Album tabs show what is still to grade, what is waiting
  for review and what is graded (a version kept), with counts.
- **You decide what Keep does.** Save beside the original, replace it (the original
  moves to an `Originals` folder), or export to a folder: every option is a setting.
- **A proper Mac app.** Settings (⌘,) hold the Claude model (your CLI's default, Opus
  or Sonnet), whether measured problems go back to Claude, Keep and culling choices,
  and update checks. The menu bar has Add Album (⌘O), Refresh (⌘R) and Keyboard
  Shortcuts (⌘/). A grade cut off by quitting is marked failed with a Try again button,
  and an expired Claude sign-in points you to the setup check.

> Gradewell is early. See the [roadmap](docs/ROADMAP.md) for what works today.

## Install

1. Download the latest `Gradewell_x.y.z_universal.dmg` from
   [Releases](https://github.com/malekandrew/Gradewell/releases).
2. Open it and drag **Gradewell** to **Applications**.
3. Open Gradewell. Builds aren't notarized by Apple, so the first time macOS says
   *"Gradewell" Not Opened* and that Apple could not verify it. Allow it in either of
   two ways:
   - Open **System Settings → Privacy & Security**, scroll to the message about
     Gradewell and click **Open Anyway**, then confirm.
   - Or run this once in Terminal:

     ```sh
     xattr -dr com.apple.quarantine /Applications/Gradewell.app
     ```

Gradewell updates itself: when a new release is out it offers to install it and restart.

### Requirements

- macOS 12 or later, Apple Silicon or Intel
- [Claude Code](https://claude.com/claude-code), signed in with `claude auth login`
- LightCraft in your Applications folder
- Optional: LightCraft's SAM 3 masking model, for AI sky and subject masks

The first screen checks all of this for you.

## Develop

You need Node 26+, Rust (stable) and Xcode command line tools.

```sh
npm install
npm run tauri dev      # run the app with hot reload
npm run tauri build    # build Gradewell.app and a DMG
```

`npx vite` alone runs the UI in a browser with sample data, which is handy for styling.

The code is split in two:

| Folder | What lives there |
| --- | --- |
| `src-tauri/` | The Rust core: setup checks, folders, the Claude CLI and LightCraft |
| `src/` | The React + TypeScript UI |
| `skills/` | Grading instructions bundled into the app and given to Claude |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how a grade runs, and
[CONTRIBUTING.md](CONTRIBUTING.md) for commit conventions.

## License

[MIT](LICENSE). Free to use, change and share, with no warranty.

Gradewell is an independent project and is not affiliated with Anthropic or LightCraft.
