# Conventions

Shared CLI, state, and output rules for every `clankutils` command.

## Names

The `clankutils` npm package provides two names for the same CLI, `clank` and `clankutils`. A new installation includes the guide and offline catalog. Tools are opt-in.

Run an installed tool with `clank <tool> ...`. The dispatcher passes arguments and the core context to the package's `ToolModule`. A missing catalog tool exits `2` with `not_installed` and an exact install command. Standalone commands such as `clank-board` belong to separate npm packages. Installing a tool through `clank` creates no links on `PATH`.

## Installation and helpers

On a VM with Node.js 24+ and npm, start with the [agent guide](../SKILL.md).

```sh
npm install -g clankutils
clank
clank guide
clank doctor --json
clank catalog --json
clank list --json
```

`catalog` describes all ten tools and reports their local versions offline. `list` shows only installed tools. A catalog entry may still be awaiting publication on npm.

Ask the user which tools to install. Use only names from the catalog. For example, after approval, run `clank install board`, then `clank board --help` and `clank doctor`. Separate multiple names with spaces. Reserve `clank install --all` for an explicit request for every tool.

Clank manages tool code under `~/.local/lib/clankutils`. Use `clank update board` for one tool or `clank update` for all installed tools. `clank remove board` keeps the data in `CLANKUTILS_HOME`.

`clank doctor --json` checks Node, SQLite and the state directory. Only helpers for installed tools appear in `data.binaries`. Each entry includes a path, reason and installation hint when missing. Optional helpers do not fail the core checks. For FFmpeg and WeasyPrint, also check `capability.ok` on the corresponding entry.

| Task | Helper on `PATH` |
| --- | --- |
| Index PDFs or import PDF statements and receipts | `pdftotext` from poppler-utils |
| Render PDF pages | `pdftoppm` from poppler-utils |
| Render HTML | WeasyPrint with `--allowed-protocols` and `pdftoppm` |
| Resize images, make contact sheets or extract keyframes | FFmpeg |
| Encode WebP | FFmpeg with the `libwebp` encoder |
| Check RSS feeds | Python 3 |

## JSON envelope

Every command that accepts `--json` writes one JSON object to stdout.

Success:

```json
{
  "ok": true,
  "tool": "list",
  "data": { "tools": [] },
  "meta": { "duration_ms": 4 }
}
```

Failure:

```json
{
  "ok": false,
  "error": {
    "code": "usage",
    "message": "unknown command: nope",
    "hint": "Run clank --help"
  }
}
```

Rules:

- `ok` is a boolean.
- Success always includes `tool`, `data`, and `meta.duration_ms`.
- Failure always includes `error.code`, `error.message`, and `error.hint`.
- Human text goes to stdout when `--json` is absent. Diagnostics may use stderr.
- `--json` output stays parseable: no banners, no progress bars, no extra lines.

## State home

`CLANKUTILS_HOME` is the shared-VM state root.

- Default: `~/.local/share/clankutils`
- Override with the environment variable
- Subtools store SQLite files and caches under this directory

Each tool keeps its own files under the resolved home.

```text
$CLANKUTILS_HOME/
  watch/watch.db
  index/index.db
  rolodex/rolodex.db
  board/board.db
  board/artifacts/
  books/books.db
  books/sources/
  sessions/last-check.json
  eval/fixtures/
  eval/eval.db
  meter/meter.db
  cache/media/
```

Point assistants on one VM at the same directory only when they should share all its contents. These include indexed document text, imported statements, watch snapshots and saved command output.

## SQLite

Open databases with the core helper:

- `node:sqlite` (`DatabaseSync`)
- `PRAGMA journal_mode = WAL`
- `PRAGMA busy_timeout = 5000` (milliseconds), unless a tool documents a different value

WAL plus `busy_timeout` is the shared-VM concurrency contract.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Runtime or IO error |
| `2` | Usage or argument error |
| `3` | Policy or check signal |

`doctor` uses `3` when a required check fails. Some commands can return a completed report with `ok: true` and exit `3`. For example, [preflight](tools/preflight.md#output) puts findings in `data.findings` and [watch](tools/watch.md#output-and-exit-codes) puts partial results in `data.results`. Check both the process exit code and the JSON.

## Optional MCP server

A later change may add a local stdio MCP server:

```bash
clank mcp [--tools preflight,watch,index]
```

The server exposes the same typed commands as the CLI. It stays on stdio inside the VM. It does not open a network port and does not replace Switchboard.

Until that command ships, `clank mcp` is reserved.

## Help and version

```bash
clank --help
clank --version
clankutils --help
clank board --help  # after installing board
```

Unknown commands and flags exit `2`.
