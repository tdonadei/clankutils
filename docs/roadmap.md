# Roadmap

Ten local-VM subtools. Each tool is one PR against this scaffold. Status for every tool is **Planned** until that PR lands.

Shared rules for every PR:

- Follow [conventions.md](conventions.md) and [AGENTS.md](../AGENTS.md)
- Store state under `CLANKUTILS_HOME`
- Support `--json` with the uniform envelope
- Add Vitest coverage, then run `npm run typecheck`, `npm test`, and `npm run build`
- Keep the diff surgical

Inter-bot messaging stays in Switchboard.

## Phase 1

### 1. `preflight`

One-PR scope: a local checker that scans files before an assistant publishes, posts, or commits.

Proposed CLI:

```bash
clank preflight scan <path> [--json]
clank preflight links <path> [--json]
clank preflight lint <path> [--json]
clank preflight images <path> [--json]
clank preflight all <path> [--json]
```

Checks:

- DLP secret and PII scan (API keys, tokens, private keys, emails, phone numbers)
- Parallel HTTP 404 link check for URLs found in the path
- Em-dash (`U+2014`) and style lint
- X 280-character lint for post drafts
- Image KB and dimension check against documented limits

State:

- `$CLANKUTILS_HOME/preflight/last-report.json` (optional cache of the last run)
- No long-lived database required

Acceptance criteria:

- `scan` flags a fixture that contains a fake AWS-style key and a sample email
- `links` reports a fixture URL that returns 404 and a fixture URL that returns 200
- `lint` fails a fixture that contains `U+2014` and a draft longer than 280 characters
- `images` fails a fixture that exceeds the documented KB or dimension cap
- `all` runs every check and exits `3` when any check fails
- `--json` uses the uniform envelope
- Clean fixtures exit `0`

### 2. `watch`

One-PR scope: a local SQLite watcher that diffs web pages, JSON endpoints, and RSS feeds.

Proposed CLI:

```bash
clank watch add <url> [--kind auto|html|json|rss] [--json]
clank watch remove <id> [--json]
clank watch list [--json]
clank watch check [--changed-only] [--json]
```

State:

- `$CLANKUTILS_HOME/watch/watch.db`
- Tables: `targets` (id, url, kind, created_at), `snapshots` (target_id, fetched_at, hash, body)

Acceptance criteria:

- `add` stores a target and `list` returns it
- First `check` records a snapshot and reports the target as new
- A second `check` against an unchanged fixture reports no change
- A changed fixture reports a diff summary
- `--changed-only --json` returns only targets whose hash changed
- Fetch and parse errors exit `1` and leave prior snapshots intact

### 3. `index`

One-PR scope: local workspace and PDF full-text search using SQLite FTS5.

Proposed CLI:

```bash
clank index build [root] [--json]
clank index search <query> [--json]
clank index status [--json]
```

State:

- `$CLANKUTILS_HOME/index/index.db`
- FTS5 table of documents with path, kind, body, and mtime
- PDF text extracted with `pdftotext` when that binary is present

Acceptance criteria:

- `build` indexes Markdown, source, and text files under the given root
- `build` indexes PDF text when `pdftotext` is available, and reports a skip when it is not
- `search` returns ranked snippets with file paths and line numbers
- A second `build` updates changed files and drops deleted files
- `--json` search hits include `path`, `line`, `rank`, and `snippet`

## Phase 2

### 4. `rolodex`

One-PR scope: a local SQLite notebook about the people in the user's life: likes and dislikes, dietary rules, clothing sizes, gift ideas, and trips.

Proposed CLI:

```bash
clank rolodex person add <name> [--json]
clank rolodex person list [--json]
clank rolodex show <person> [--json]
clank rolodex rule add <person> <rule> [--json]
clank rolodex trip add <person> <name> [--json]
clank rolodex gift add <person> <item> [--size <size>] [--json]
clank rolodex query <text> [--json]
```

State:

- `$CLANKUTILS_HOME/rolodex/rolodex.db`
- Tables: `people`, `likes`, `rules`, `sizes`, `gifts`, `trips`

Acceptance criteria:

- CRUD for people, rules, trips, and gifts persists across process restarts
- `show` returns one person's likes, dislikes, rules, sizes, gifts, and trips
- `gift add` stores an optional clothing size
- `query` returns matching people and related notebook fields
- `--json` list, show, and query payloads are stable and documented in `--help`

### 5. `board`

One-PR scope: shared-VM team state for assistants that share one filesystem: checklists, digests, and an artifact bus.

Proposed CLI:

```bash
clank board status [--json]
clank board checklist add <title> [--json]
clank board checklist check <id> [--json]
clank board checklist list [--json]
clank board digest write <text> [--json]
clank board digest latest [--json]
clank board put <key> <path> [--json]
clank board get <key> [--json]
```

State:

- `$CLANKUTILS_HOME/board/board.db`
- Tables: `checklist_items`, `digests`, `artifacts` (key, path, sha256, updated_at)
- Artifact bytes live under `$CLANKUTILS_HOME/board/artifacts/`

Acceptance criteria:

- Two processes using the same `CLANKUTILS_HOME` see the same checklist and digest
- `put` copies a file into the artifact store and records its hash
- `get` prints the stored path and hash
- `status` summarizes open checklist items, latest digest time, and artifact count
- Concurrent writes succeed under WAL and `busy_timeout`

### 6. `media`

One-PR scope: deterministic local media transforms for assistant artifacts.

Proposed CLI:

```bash
clank media webp <input> --target-kb <n> [--out <path>] [--json]
clank media resize <input> --width <n> [--height <n>] [--out <path>] [--json]
clank media pdf-png <input.pdf> [--out <dir>] [--json]
clank media sheet <images...> [--out <path>] [--json]
clank media keyframes <video> [--count <n>] [--out <dir>] [--json]
clank media html-png <template.html> [--out <path>] [--json]
```

State:

- `$CLANKUTILS_HOME/cache/media/` for intermediate files
- No database required

Acceptance criteria:

- `webp --target-kb` writes a WebP at or under the requested size, or exits `3` if the target is impossible
- `resize` writes the requested dimensions
- `pdf-png` writes one PNG per page when the documented PDF helper is present
- `sheet` writes a contact sheet from the given images
- `keyframes` writes the requested number of frames when `ffmpeg` is present
- `html-png` renders a local HTML template to PNG
- Missing optional binaries produce a clear error and exit `1`
- Repeated runs with the same inputs produce the same output hash

## Phase 3

### 7. `books`

One-PR scope: a local finance and receipt warehouse built from bank CSVs, PDF statements, and receipt files.

Proposed CLI:

```bash
clank books import csv <file> [--json]
clank books import pdf <file> [--json]
clank books import receipt <file> [--json]
clank books list [--json]
clank books report [--month <YYYY-MM>] [--json]
```

State:

- `$CLANKUTILS_HOME/books/books.db`
- Tables: `accounts`, `transactions`, `receipts`, `imports`
- Raw source files copied under `$CLANKUTILS_HOME/books/sources/`

Acceptance criteria:

- CSV import maps date, amount, and description from a documented fixture format
- PDF statement import extracts transactions when `pdftotext` is present
- Receipt import stores path, hash, and any parsed total
- Re-importing the same source is idempotent
- `report` totals inflows, outflows, and receipt coverage for the requested month
- No network calls; all parsing stays on the VM

### 8. `sessions`

One-PR scope: a health checker for persistent VM browser profiles, logins, and cookies.

Proposed CLI:

```bash
clank sessions list [--json]
clank sessions check [--profile <name>] [--json]
clank sessions doctor [--json]
```

State:

- Reads browser profile directories already on the VM
- `$CLANKUTILS_HOME/sessions/last-check.json` for the latest health report
- Does not upload cookies or session tokens

Acceptance criteria:

- `list` finds documented Chromium or Chrome profile directories on the VM
- `check` reports cookie store presence, expiry of sampled cookies, and last profile write time
- Expired or missing session stores exit `3`
- `--json` never prints cookie values or tokens
- `doctor` summarizes profile count, readable stores, and stale profiles

### 9. `eval`

One-PR scope: a local regression and benchmark harness for skills and scripts against saved fixtures.

Proposed CLI:

```bash
clank eval list [--json]
clank eval run <name> [--json]
clank eval run --all [--json]
clank eval record <name> -- <command...>
```

State:

- Fixtures and expected outputs under `$CLANKUTILS_HOME/eval/fixtures/`
- Run history in `$CLANKUTILS_HOME/eval/eval.db` (`runs`, `cases`, `timings`)

Acceptance criteria:

- `record` saves stdout, stderr, exit code, and duration for a command
- `run` replays the command and compares against the saved fixture
- A matching replay exits `0`; a mismatch exits `3`
- `run --all` reports pass, fail, and duration per case
- `--json` includes case name, ok flag, and `duration_ms`

### 10. `meter`

One-PR scope: local routine telemetry for assistants: no-change rates, script failures, and a `/workspace` disk and cache report.

Proposed CLI:

```bash
clank meter record <name> --status ok|fail|nochange [--json]
clank meter report [--json]
clank meter disk [--json]
```

State:

- `$CLANKUTILS_HOME/meter/meter.db`
- Tables: `events` (name, status, recorded_at), plus cached disk samples

Acceptance criteria:

- `record` appends an event with a timestamp
- `report` shows counts and rates for `ok`, `fail`, and `nochange` per routine name
- `disk` reports `/workspace` usage and `$CLANKUTILS_HOME` cache size
- `--json` report includes rates as numbers between 0 and 1
- The tool reads local files only

## Scaffold (this PR)

Already in tree:

- Shared core: JSON envelope, `CLANKUTILS_HOME`, SQLite opener, exit codes, catalog
- `clank` / `clankutils` with `--help`, `--version`, `list`, and `doctor`
- Installer skeleton for whole-kit and `--only <tool>`
- CI: `typecheck`, `test`, `build` on Node 24

Next: one PR per subtool, starting with `preflight`. Each PR edits only that tool's directory, tests, and docs.
