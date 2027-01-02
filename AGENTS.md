# Working on clankutils

## Set up an agent

> Install the clankutils npm CLI on your VM, run clank and follow clank guide, ask what I need, then install only the tools I approve and report what you verified.

Run `node -v` and `npm -v` first. With Node 24+ and npm, use `npm install -g clankutils` for the CLI. Read [SKILL.md](SKILL.md) or run `clank guide`. Run `clank doctor`, `clank list --json` and `clank catalog --json` before recommending anything. A fresh installation has zero tools.

Ask about repeated work and privacy. Explain the smallest useful selection and wait for approval. Install only approved names, for example `clank install board`. Verify with `clank list`, `clank board --help` and `clank doctor`. Report what worked and what you skipped. Never default to `--all`. Adding system helpers or deploying services needs its own approval.

Respect the existing `CLANKUTILS_HOME`. Sharing it shares records. Tool code lives separately under `~/.local/lib/clankutils`. Use `clank update board` to update and `clank remove board` to remove code while keeping data.

## Contribute

- Keep changes small. Remove dead code and avoid new dependencies. Core lives in [clankutils/core](https://github.com/clankutils/core). Each tool lives in its own repository in the same organization.
- Maintain the offline catalog in `src/catalog.ts`. Check facts against each tool's sources and [guides](docs/tools/). Keep [SKILL.md](SKILL.md) usable offline and aligned with the CLI.
- Follow [CLI conventions](docs/conventions.md). Preserve both aliases, tool arguments, JSON envelopes, exit codes and data paths.
- Accept exact catalog names only. Keep npm arguments separate, scripts disabled and versions bounded. Never load a tool from the caller's project or the shared data home. No telemetry.
- Use Node 24+, TypeScript, Vitest and the npm lockfile. Run `npm ci`, `npm audit --audit-level=high`, `npm run verify` and `npm pack --dry-run`. Keep tests offline and isolate HOME and CLANKUTILS_HOME. Test the packed CLI in a temporary home before release.
- Keep secrets, tokens, cookies and private identifiers out of code, docs, fixtures and logs. Use terse Unix help and zero U+2014 characters.
- Open a PR against `main`. Never push to `main` or merge your own PR. See [Releasing](README.md#releasing) for the maintainer workflow.
