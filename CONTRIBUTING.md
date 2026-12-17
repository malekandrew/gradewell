# Contributing

Thanks for helping. A few conventions keep releases automatic.

## Commits

Releases are cut by [semantic-release](https://semantic-release.gitbook.io) from commit
messages on `main`, so use [Conventional Commits](https://www.conventionalcommits.org):

| Prefix | Release |
| --- | --- |
| `fix: …` | patch (1.2.**3**) |
| `feat: …` | minor (1.**3**.0) |
| `feat!: …` or a `BREAKING CHANGE:` footer | major (**2**.0.0) |
| `docs:`, `ci:`, `chore:`, `refactor:`, `test:`, `style:` | no release |

Keep commits atomic: one logical change per commit, each one building on its own.

## Before you open a pull request

```sh
npm run typecheck
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

## Privacy

Never commit photos, sample shots, `.gradewell` folders or anything personal. The
`.gitignore` blocks common image and RAW formats; please don't force-add them.
