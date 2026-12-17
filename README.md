<p align="center"><img src="assets/icon.svg" width="112" alt="Gradewell logo"></p>

<h1 align="center">Gradewell</h1>

<p align="center">Point it at a folder of photos and let Claude grade them in LightCraft.</p>

---

Gradewell is a small macOS app that grades whole folders of photos for you. It drives
LightCraft through its MCP server and uses Claude, through the
Claude CLI you already have, to read each photo and build finished edits: a natural
version, a stronger look, and an adaptive version chosen for that photo.

- **No account and no API key.** Gradewell runs the Claude CLI on your Mac, so grading
  uses your own Claude subscription.
- **Nothing is imported.** An album is just a folder. Gradewell reads the photos where
  they are and keeps its work in a hidden `.gradewell` folder beside them, one subfolder
  per photo, until you keep a version.
- **Profiles.** Choose which versions to make, whether cropping is allowed and whether AI
  masks are used, and save that as a profile.
- **You decide what Keep does.** Replace the original, save beside it, or export
  elsewhere: every option is a setting.

> Gradewell is early. See the [roadmap](docs/ROADMAP.md) for what works today.

## Install

1. Download the latest `Gradewell_x.y.z_universal.dmg` from
   [Releases](https://github.com/malekandrew/Gradewell/releases).
2. Open it and drag **Gradewell** to **Applications**.
3. The first time, right-click Gradewell in Applications and choose **Open** (builds are
   not notarized yet).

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
