<p align="center">
  <img src="assets/clankutils-banner.png" alt="clankutils: Local-first Unix utilities for AI assistants; illustrated Clank mascot holding a wrench" width="1280" />
</p>

# clankutils

`clankutils` is an MIT-licensed CLI toolkit for personal AI assistants. It runs on a Linux VM and stores state on the local filesystem.

`clank watch check` fetches saved targets over HTTP or HTTPS. `clank preflight links` and `clank preflight all` request URLs found in files. Use trusted inputs for these commands.

When several assistants share one VM and one filesystem, they share one `CLANKUTILS_HOME`. That shared home is the team multiplier: the same SQLite files, caches, and reports are visible to every assistant on the box.

Install the whole kit, or use `--only <tool>` to link just one subtool alongside the shared CLI. Inter-bot messaging stays in Switchboard.

## Quickstart

```bash
git clone https://github.com/tdonadei/clankutils.git
cd clankutils
./scripts/install.sh
export PATH="$HOME/.local/bin:$PATH"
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

All ten subtools are available. Run `clank list --json` to check the installed catalog and `clank <tool> --help` for usage.

| Tool | Phase | What it does | Status |
| --- | --- | --- | --- |
| `preflight` | 1 | DLP secret and PII scan, parallel 404 link check, em-dash and style lint, X 280-char lint, image KB and dimension check | Available |
| `watch` | 1 | Local SQLite web, JSON, and RSS diff watcher with `--changed-only --json` | Available |
| `index` | 1 | Local workspace and PDF FTS5 search with ranked snippets and line numbers | Available |
| `rolodex` | 2 | Local SQLite notebook of preferences, dietary rules, clothing sizes, gift ideas, and trips | Available |
| `board` | 2 | Local SQLite shared-VM team state, checklists, digests, and artifact bus | Available |
| `media` | 2 | WebP compression to a target size, image resizing, PDF and HTML to PNG, contact sheets, and keyframes | Available |
| `books` | 3 | Local SQLite finance and receipt warehouse from bank CSVs, PDF statements, and receipts | Available |
| `sessions` | 3 | Persistent VM browser profile login and cookie health checker | Available |
| `eval` | 3 | Local skill and script regression and benchmark harness against saved fixtures | Available |
| `meter` | 3 | Local routine telemetry, no-change rates, script failures, and `/workspace` disk and cache report | Available |

## Docs

- [Roadmap](docs/roadmap.md) covers the three phases, tool guides and acceptance criteria.
- [Conventions](docs/conventions.md): CLI names, `--json` envelope, `CLANKUTILS_HOME`, exit codes, optional MCP
- [Brand](docs/brand.md): visual identity, mascot, ten-tool card system, and voice
- [AGENTS.md](AGENTS.md): guided install and engineering rules
- [SKILL.md](SKILL.md): root install skill for assistants

## Requirements

- Node.js 24 or newer
- Linux VM with a writable home directory

Run `clank doctor --json` to check the VM. Missing optional helpers do not fail the core checks. Each entry in `data.binaries` reports the executable path, the reason for its status and the tools that use it.

When doctor finds FFmpeg or WeasyPrint, it also checks one feature in each. Read `ffmpeg.capability.ok` for `media webp` and `weasyprint.capability.ok` for `media html-png`.

| Command | Optional helper on `PATH` |
| --- | --- |
| `index build` for PDFs and `books import` for PDF statements or receipts | `pdftotext` from `poppler-utils` |
| `media pdf-png` | `pdftoppm` from `poppler-utils` |
| `media html-png` | `weasyprint` with `--allowed-protocols` and `pdftoppm` |
| `media resize`, `media sheet`, `media keyframes` | `ffmpeg` |
| `media webp` | `ffmpeg` with the `libwebp` encoder |
| `watch check` for RSS feeds | `python3` |

Doctor also reports `cwebp`. No subtool requires it.

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Thomas Donadei.
