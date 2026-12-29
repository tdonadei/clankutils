<p align="center">
  <img src="assets/clankutils-banner.png" alt="clankutils banner: Local-first Unix utilities for AI assistants" width="1280" />
</p>

# clankutils

<p>
  <img src="assets/clankutils-logo.png" alt="Clank, the clankutils mascot" width="96" />
</p>

`clankutils` is a public, MIT-licensed, modular CLI toolkit for personal AI assistants. It runs 100% inside the assistant's own Linux VM. State lives on the local filesystem. Cloudflare and other external hosts stay out of the loop.

When several assistants share one VM and one filesystem, they share one `CLANKUTILS_HOME`. That shared home is the team multiplier: the same SQLite files, caches, and reports are visible to every assistant on the box.

Install the whole kit, or install a single subtool with `--only <tool>`. Inter-bot messaging stays in Switchboard.

## Quickstart

```bash
git clone https://github.com/tdonadei/clankutils.git
cd clankutils
./scripts/install.sh
```

Then:

```bash
clankutils --help
clank --help
clank list
clank doctor
```

`clank` and `clankutils` are the same binary. Both names land in `~/.local/bin`.

Single subtool:

```bash
./scripts/install.sh --only preflight
```

State home (override as needed):

```bash
export CLANKUTILS_HOME="${CLANKUTILS_HOME:-$HOME/.local/share/clankutils}"
clank doctor --json
```

## Catalog

All ten subtools are planned. This repo currently ships the shared core, `list`, and `doctor`. Codex will land each subtool in its own PR against this scaffold.

| Tool | Phase | What it does | Status |
| --- | --- | --- | --- |
| `preflight` | 1 | DLP secret and PII scan, parallel 404 link check, em-dash and style lint, X 280-char lint, image KB and dimension check | Planned |
| `watch` | 1 | Local SQLite web, JSON, and RSS diff watcher with `--changed-only --json` | Planned |
| `index` | 1 | Local workspace and PDF FTS5 search with ranked snippets and line numbers | Planned |
| `taste` | 2 | Local SQLite people, dietary rules, places, trips, gifts, and sizes graph | Planned |
| `board` | 2 | Local SQLite shared-VM team state, checklists, digests, and artifact bus | Planned |
| `media` | 2 | Deterministic WebP and resize to a target KB, PDF to PNG, contact sheets, keyframes, HTML to PNG templates | Planned |
| `books` | 3 | Local SQLite finance and receipt warehouse from bank CSVs, PDF statements, and receipts | Planned |
| `sessions` | 3 | Persistent VM browser profile login and cookie health checker | Planned |
| `eval` | 3 | Local skill and script regression and benchmark harness against saved fixtures | Planned |
| `meter` | 3 | Local routine telemetry, no-change rates, script failures, and `/workspace` disk and cache report | Planned |

## Docs

- [Roadmap](docs/roadmap.md): one-PR scopes, subcommands, state, and acceptance criteria
- [Conventions](docs/conventions.md): CLI names, `--json` envelope, `CLANKUTILS_HOME`, exit codes, optional MCP
- [Brand](docs/brand.md): palette, type, mascot cards, and voice
- [AGENTS.md](AGENTS.md): guided install and engineering rules
- [SKILL.md](SKILL.md): root install skill for assistants

## Requirements

- Node.js 24 or newer
- Linux VM with a writable home directory
- Optional system binaries used by later subtools: `pdftotext`, `cwebp`, `ffmpeg`

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Thomas Donadei.
