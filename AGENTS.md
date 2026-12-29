# AGENTS.md

Instructions for AI assistants and human contributors working in `clankutils`.

## Guided install

Read [SKILL.md](SKILL.md) and follow one of the two paths below. Confirm Node 24+ first (`node -v`).

### Whole kit

1. Clone `https://github.com/tdonadei/clankutils.git` into the assistant VM.
2. Run `./scripts/install.sh`.
3. Ensure `~/.local/bin` is on `PATH`.
4. Set `CLANKUTILS_HOME` if the default `~/.local/share/clankutils` is wrong for this VM.
5. Run `clank doctor` and `clankutils --help`.
6. Run `clank list` and confirm all ten subtools appear as planned until their PRs land.

### Single subtool

1. Clone the same repo.
2. Run `./scripts/install.sh --only <tool>` where `<tool>` is one of: `preflight`, `watch`, `index`, `rolodex`, `board`, `media`, `books`, `sessions`, `eval`, `meter`.
3. Set `CLANKUTILS_HOME` the same way as the whole-kit path.
4. Run `clank doctor`.
5. Use `clank list --json` to confirm the requested tool name is in the catalog.

Until a subtool PR lands, `--only <tool>` installs the shared core CLI and records the requested tool. The subtool commands themselves arrive in later PRs.

## Shared VM

If several assistants share one filesystem, point every assistant at the same `CLANKUTILS_HOME`. SQLite databases use WAL mode and `busy_timeout` so concurrent readers and writers can share that home.

## Engineering rules

These rules apply to every contributor, including Codex.

### Poteto mode

- Keep diffs small and surgical.
- Subtract before adding. Delete unused code in the same change that makes it unused.
- Prove the change works: `npm run typecheck`, `npm test`, and `npm run build`.
- Prefer the smallest helper that does the job. Leave frameworks and extra layers out.

### Workflow

- Open a pull request for every change. Target `main`.
- Never merge your own PR.
- Never push directly to `main`.
- One subtool per PR after this scaffold, following [docs/roadmap.md](docs/roadmap.md).

### Text and secrets

- Use zero em-dashes (`U+2014`) in any file.
- Keep secrets, tokens, cookies, and private identifiers out of the repo, fixtures, logs, and docs.
- Use terse Unix voice in CLI help and docs.

### Runtime and build

- Node 24 or newer.
- Use built-in `node:sqlite` for local databases. Skip native addons.
- Ship standalone zero-dependency ESM bundles with `esbuild`.
- Verify with Vitest, `tsc --noEmit`, and `esbuild`.

### CLI contract

Follow [docs/conventions.md](docs/conventions.md):

- `clank` and `clankutils` aliases, plus `clank-<tool>` symlinks when a subtool ships
- Uniform `--json` envelope
- Exit codes `0`, `1`, `2`, `3`
- `CLANKUTILS_HOME` as the shared state root

## Out of scope

Inter-bot messaging stays in Switchboard. Do not add a message bus, hosted relay, or Cloudflare worker to this repo.
