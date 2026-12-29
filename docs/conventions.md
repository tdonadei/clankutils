# Conventions

Shared CLI, state, and output rules for every `clankutils` command.

## Names

The toolkit binary has two aliases:

- `clank`
- `clankutils`

Both point at the same ESM bundle. Help text accepts either name, so `$ clankutils --help` on the banner matches a real command.

When a subtool ships, install a standalone symlink:

- `clank-preflight`
- `clank-watch`
- `clank-index`
- `clank-rolodex`
- `clank-board`
- `clank-media`
- `clank-books`
- `clank-sessions`
- `clank-eval`
- `clank-meter`

Each symlink runs the same dispatcher with the tool name preselected. `clank <tool> ...` remains valid.

The dispatcher loads tools from `packages/registry.ts`. Each tool lives in `packages/<tool>/index.ts` and exports `tool`. `clank <tool> --help` and `clank-<tool> --help` go to that module. A planned stub exits `2` with JSON error code `not_available`.

## Installation and helpers

The [installer](../scripts/install.sh) runs `npm ci` and `npm run build`, then links the bundle into `~/.local/bin`. Keep the checkout in place and add that directory to your shell's `PATH`. To link just one standalone tool alongside `clank` and `clankutils`, use `./scripts/install.sh --only preflight`. The shared bundle still includes all ten tools.

Run `clank doctor --json` to check Node 24+, SQLite and the state directory. Optional helpers appear in `data.binaries` with a path, reason and list of tools. Missing helpers do not fail the core checks. For FFmpeg and WeasyPrint, also check `capability.ok` on the corresponding entry.

| Task | Helper on `PATH` |
| --- | --- |
| Index PDFs or import PDF statements and receipts | `pdftotext` from poppler-utils |
| Render PDF pages | `pdftoppm` from poppler-utils |
| Render HTML | WeasyPrint with `--allowed-protocols` and `pdftoppm` |
| Resize images, make contact sheets or extract keyframes | FFmpeg |
| Encode WebP | FFmpeg with the `libwebp` encoder |
| Check RSS feeds | Python 3 |

Doctor also reports `cwebp`. No tool requires it.

## JSON envelope

Every command that accepts `--json` writes one JSON object to stdout.

Success:

```json
{
  "ok": true,
  "tool": "list",
  "data": {},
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

Suggested layout:

```text
$CLANKUTILS_HOME/
  preflight/
  watch/watch.db
  index/index.db
  rolodex/rolodex.db
  board/board.db
  books/books.db
  sessions/
  eval/
  meter/meter.db
  cache/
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
clank list --json
clank doctor --json
```

Unknown commands and flags exit `2`.
