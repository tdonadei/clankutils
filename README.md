<h1 align="center">
  <picture>
    <source media="(max-width: 480px)" srcset="assets/brand/banner.svg">
    <img src="assets/brand/readme.svg" width="960" alt="clankutils · Clank strides forward with a wrench and a thumbs-up">
  </picture>
</h1>

<p align="center">
  <strong>One command for your AI agent. Ten optional tools.</strong><br>
  Install <code>clank</code> on its Linux VM. Choose the tools together.
</p>

<p align="center">
  <a href="https://github.com/clankutils/clankutils/actions/workflows/verify.yml"><img src="https://github.com/clankutils/clankutils/actions/workflows/verify.yml/badge.svg?branch=main" alt="CI on main"></a>
  <a href="LICENSE"><img src="assets/brand/badges/license.svg" alt="MIT license"></a>
  <a href="#how-agents-install-it"><img src="assets/brand/badges/node.svg" alt="Node.js 24 or newer"></a>
</p>

<p align="center">
  <a href="#how-agents-install-it"><strong>How agents install it</strong></a> ·
  <a href="#tool-tour">Tool tour</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#field-tested">Field-tested</a> ·
  <a href="#docs">Docs</a>
</p>

**“Did we book the hotel?”** You start a new chat halfway through planning a trip. Your assistant reads yesterday’s note on the board. The train is booked, but you still need a room. It picks up the hotel search without asking you to recap the trip.

## How agents install it

Paste this one line into a chat with your agent.

> Install the clankutils npm CLI on your VM, run clank and follow clank guide, ask what I need, then install only the tools I approve and report what you verified.

With Node.js 24+ and npm, the agent starts here.

```sh
node -v
npm install -g clankutils
clank
clank guide
clank doctor
clank catalog
clank list
# No tools installed
```

The npm package supplies both `clank` and `clankutils`. The guide and catalog work offline. If the global npm prefix is read-only, use `npm install -g --prefix "$HOME/.local" clankutils` and put `$HOME/.local/bin` on PATH.

**Start with the work.** For the hotel handoff above, the agent could suggest just board. It should explain who can read the notes, ask permission and wait. After approval, it can run the following.

```sh
clank install board
clank list --json
clank board --help
clank doctor
```

| Later, with approval | Command |
| --- | --- |
| Add one or more tools | `clank install index media` |
| Browse use cases, examples, privacy and helpers | `clank catalog --json` |
| Update named tools or all installed tools | `clank update board` or `clank update` |
| Remove code and keep data | `clank remove board` |
| Try the entire catalog, only on explicit request | `clank install --all` |

Management commands never prompt. Install accepts exact catalog names, fetches `@clankutils/<name>@^0.1.0` from npm with scripts disabled and keeps a private installation under `~/.local/lib/clankutils`. Repeat installs skip existing tools. A failed download leaves other tools in place. Check `clank list` after a partial failure.

Run `clank <name> ...` after installation. Missing tools give an install hint. Clank never installs them implicitly. Standalone commands like `clank-board` belong to the individual npm packages. The CLI uses only tools it installed. No telemetry.

**What survives a reset?** Notes, indexes and receipts live in `~/.local/share/clankutils` by default. They last as long as the VM keeps those files. Point assistants on one VM at the same `CLANKUTILS_HOME` only if they should share everything there.

<details>
<summary><strong>Optional helpers, JSON output and exit codes</strong></summary>

Read `data.binaries` in `clank doctor --json` for the installed tools. Missing optional helpers do not fail the core checks. Install only what you need, then rerun `clank doctor --json`.

- **poppler-utils** extracts PDF text and renders PDF pages. **WeasyPrint** with `--allowed-protocols` also needs Poppler to render HTML to PNG.
- **FFmpeg** resizes images and extracts video frames. WebP needs its `libwebp` encoder.
- **Python 3** parses RSS feeds. See the [helper checks and installation](docs/conventions.md#installation-and-helpers).

Add `--json` for one object on stdout. When `ok` is true, read `tool`, `data` and `meta.duration_ms`. Otherwise read `error.code`, `error.message` and `error.hint`.

| Exit | What the agent should do |
| ---: | --- |
| `0` | Use the result. |
| `1` | Check the runtime, files or missing helper. |
| `2` | Fix the arguments. |
| `3` | Inspect findings, a failed check or partial results. A completed report can still have `ok: true`. |

</details>

## Tool tour

<p align="center">
  <img src="assets/brand/tool-sheet.webp" width="960" alt="The top row shows preflight, watch, index, rolodex and board. The bottom row shows media, books, sessions, eval and meter.">
</p>

Each card links to a guide. The **AVAILABLE** stamps date from the old monorepo. Tools now ship separately. At this CLI release, board, books, eval, index, media and meter have npm releases. Preflight, rolodex, sessions and watch are coming separately. If a package is unavailable, skip it and try again later.

For a demo, install just the chosen tool with `clank install <name>` and run its example in a fresh shell. Use a temporary data home to keep samples separate from real work.

```sh
demo=$(mktemp -d) &&
export CLANKUTILS_HOME="$demo" &&
printf 'Train fare for the trip\n' > "$demo/notes.md" &&
printf 'date,amount,description\n2026-12-29,-24.50,Train fare\n' > "$demo/trip.csv"
```

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/preflight.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/preflight.svg" alt="A propeller pilot salutes">
</picture>
&nbsp;

### [preflight](docs/tools/preflight.md)

Catch a stray token or email address before sharing a folder.

```bash
clank preflight scan "$demo/notes.md"
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/watch.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/watch.svg" alt="An alarm clock cups one ear">
</picture>
&nbsp;

### [watch](docs/tools/watch.md)

Save a page, JSON endpoint or RSS feed to spot changes between checks.

```bash
clank watch add https://www.amtrak.com/
# 1 auto https://www.amtrak.com/
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/index.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/index.svg" alt="A filing cabinet points the way">
</picture>
&nbsp;

### [index](docs/tools/index.md)

Find the exact line in a local file or PDF without rereading the whole folder.

```bash
clank index build "$demo"
clank index search "train fare"
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/rolodex.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/rolodex.svg" alt="A rotary file holds up a contact card">
</picture>
&nbsp;

### [rolodex](docs/tools/rolodex.md)

Look up a dinner guest’s dietary restrictions before suggesting a restaurant.

```bash
clank rolodex person add Mina
clank rolodex rule add Mina "no peanuts"
clank rolodex query peanuts --fuzzy
# Mina [exact 3] rules: no peanuts
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/board.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/board.svg" alt="A portable television gives a thumbs-up">
</picture>
&nbsp;

### [board](docs/tools/board.md)

Leave a short handoff so the next session knows which booking is still open.

```bash
clank board digest write \
  "Train booked. Find a hotel."
clank board digest latest
# Train booked. Find a hotel.
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/media.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/media.svg" alt="A twin-reel projector marches along">
</picture>
&nbsp;

### [media](docs/tools/media.md)

Use FFmpeg with `libwebp` to fit an image under an attachment limit at its original dimensions. Replace `banner.png` with your input file.

```bash
clank media webp --target-kb 100 \
  banner.png \
  --out "$demo/banner.webp"
# …/banner.webp
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/books.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/books.svg" alt="A bespectacled cash register reads a receipt">
</picture>
&nbsp;

### [books](docs/tools/books.md)

File a bank statement and check which expenses still need receipts.

```bash
clank books import csv "$demo/trip.csv"
clank books report
# Outflows  24.50
# Receipts  0/1 covering 0.00
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/sessions.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/sessions.svg" alt="A padlock waves mid-stride">
</picture>
&nbsp;

### [sessions](docs/tools/sessions.md)

Find local browser profiles and flag stale cookies before starting a task that needs a login.

```bash
clank sessions list
# No profiles found
# chromium  missing
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/eval.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/eval.svg" alt="A bubbling flask raises one finger">
</picture>
&nbsp;

### [eval](docs/tools/eval.md)

Replay a trusted command to catch changes in its output or exit code.

```bash
clank eval record catalog -- clank catalog
clank eval run catalog
# pass catalog
```

<br clear="right"><br>

<picture>
  <source media="(max-width: 600px)" srcset="assets/brand/cards/meter.svg" width="100%">
  <img align="right" width="30%" src="assets/brand/cards/meter.svg" alt="A dial gauge flexes both arms">
</picture>
&nbsp;

### [meter](docs/tools/meter.md)

Spot a routine that keeps running without finding anything new.

```bash
clank meter record fares \
  --status nochange
clank meter report
# fares  …  nochange 1 (100%)
```

<br clear="right"><br>

**What stays local?** After installation, these examples run offline. When you ask watch to check saved targets or preflight to check links (`links` or `all`), the VM makes HTTP requests. Use trusted targets and files.

## Benchmarks

These historical numbers measure the old monorepo. We timed fresh CLI processes on a Codex Cloud VM running Debian 13 with a 4-CPU quota, 16 GiB of memory and Node.js 24.22.3. Each time is the median of five offline runs, including startup.

| Workload | Median wall time |
| --- | --- |
| **index** · 1,000 Markdown files | Build 140.5 ms · Search 52.8 ms |
| **preflight** · Same 1,000 files | Scan 205.4 ms |
| **books** · 1,000 transactions | Import 69.9 ms · List 51.8 ms |
| **board** · Three tasks and a handoff | Status 50.4 ms · Checklist 52.4 ms · Digest 52.6 ms |
| **rolodex** · 50 contacts | Query 57.6 ms |
| **meter** · 200 events | Report 52.9 ms |
| **media** · Banner and tool sheet | WebP 1,064.6 ms · Resize 357.3 ms |

[Reproduce the historical run and see all 15 measurements](docs/benchmarks.md)

## Field-tested

In separate field tests on December 29, 2026, two AI assistants tried the old monorepo in their own workflows.

| Tool | What the assistants saw |
| --- | --- |
| **index** | A 686-file Python standard library plus a PDF indexed in 0.41 s (about 1,676 files/s). A mixed set of 649 documents reached about 330 files/s with 79 MB peak RSS. A search took about 0.1 s. |
| **board** | After a context reset, status, checklist and digest reads took 0.05 to 0.09 s. |
| **media** | With a 200 KB target, all 12 pieces of artwork converted to WebP below the limit at their original dimensions. At a 150 KB target, structural similarity (SSIM) against the sources ranged from 0.996 to 0.9996. |
| **rolodex** | Queries took 0.09 to 0.16 s. |
| **meter** | A 385 KB JSON report reached `jq` without truncation. |

<details>
<summary><strong>Usefulness ratings</strong> · Average of the two assistants, out of 5</summary>

| Score | Tools |
| ---: | --- |
| 4.5 | board, media, index |
| 3.5 | preflight, books |
| 3 | eval, watch, meter, rolodex |
| 2.5 | sessions |

</details>

## Docs

[Tool guides](docs/tools/) · [CLI conventions](docs/conventions.md) · [Roadmap](docs/roadmap.md) · [Brand guide](docs/brand.md) · [Contributing](AGENTS.md) · [Agent guide](SKILL.md)

## Releasing

For a new package, a maintainer must [stage the first version](https://docs.npmjs.com/staged-publishing/) before configuring trusted publishing. npm creates a public `0.0.0-stage` placeholder and keeps the release contents private until approval.

On npmjs.com, open the **Settings** for `clankutils` and configure **Trusted publishing** once. Choose **GitHub Actions**, organization `clankutils`, repository `clankutils` and workflow `publish.yml`. Allow staging only. Under **Publishing access**, select **Require two-factor authentication and disallow tokens**.

Bump the version in `package.json` and the lockfile in a PR. After merging, publish a GitHub Release tagged `vX.Y.Z` matching that version. GitHub Actions verifies the package and stages it using OIDC. A maintainer reviews and approves the release on npmjs.com with 2FA.

[MIT license](LICENSE) · Copyright 2026 Thomas Donadei
