# Offline benchmarks

These historical results measure the old monorepo, which bundled all ten tools into one CLI. The npm installer and separately published tools have not been benchmarked here.

On December 29, 2026, a Codex Cloud VM built an index of 1,000 Markdown files in **140.5 ms** and returned ten search hits in **52.8 ms**. Both times include starting Node. These medians cover the generated files below. See the [two assistants’ field tests](../README.md#field-tested) for results on other inputs.

## Reproduce the run

Use Linux with Node.js 24+, npm and FFmpeg with the `libwebp` encoder on `PATH`. From a clone of [clankutils](https://github.com/clankutils/clankutils), create a separate worktree at the commit that added the benchmark. Its CLI source matches the measured revision.

```bash
git worktree add --detach ../clankutils-bench 9e5e3d4843bd5a26b8ed223742cb183802e7c20b
cd ../clankutils-bench
npm ci
npm run build
node scripts/bench.ts
```

After the build, [the historical benchmark](https://github.com/clankutils/clankutils/blob/9e5e3d4843bd5a26b8ed223742cb183802e7c20b/scripts/bench.ts) runs offline. It creates a temporary directory, sets its own `CLANKUTILS_HOME` for every child process and removes the directory on completion. It uses synthetic data and two images already in the repository. The browser check points at a test profile and the watch command only reads the saved list.

## Machine

| Component | Measured environment |
| --- | --- |
| CLI source | [`ff58761`](https://github.com/clankutils/clankutils/commit/ff587612c4b4523aecd34fd7fc884d4246b03a32) on `main` |
| System | Debian 13.7 (trixie), Linux 6.18.64, x86-64, KVM |
| CPU | Intel Xeon Platinum 8573C, 5 logical CPUs visible, cgroup quota of 4 CPUs |
| Memory | 16 GiB cgroup limit |
| Runtime | Node.js 24.22.3, SQLite 3.54.1 |
| Media | FFmpeg 7.1.5-0+deb13u1 with `libwebp` |

## What the timer measures

The script runs five rounds in the order below. Each measurement starts just before spawning a fresh `node dist/clank.mjs --json` process and stops after the process exits and the parent captures stdout. It includes startup, SQLite work, file I/O, helper processes and JSON output. Fixture setup, parsing the result in the parent and checking its contents happen outside the timer.

Every round starts with a new index and ledger. Search follows the build, and list follows import. Read-only queries reuse seeded data. The script keeps the first round and leaves OS caches alone. It stops if a command fails or a result check fails.

| Command | Work per invocation | Median (ms) |
| --- | --- | ---: |
| `index build` | Index 1,000 daily delivery logs, each with 50 stops. The Markdown totals 2,905,390 bytes. | 140.5 |
| `index search` | Search for `Riverside depot` and return the first 10 hits with snippets. | 52.8 |
| `preflight scan` | Scan the same 1,000 files for secrets and personal data. | 205.4 |
| `books import csv` | Import 1,000 dated fuel expenses into an empty ledger. | 69.9 |
| `books list` | Return all 1,000 transactions as JSON. | 51.8 |
| `board status` | Read counts and the latest digest time from a board with 3 open items and 1 digest. | 50.4 |
| `board checklist list` | Read the 3 open tasks. | 52.4 |
| `board digest latest` | Retrieve the saved handoff. | 52.6 |
| `rolodex query` | Find the 10 people who like espresso among 50 contacts. | 57.6 |
| `meter report` | Summarize 200 events across 10 routines. | 52.9 |
| `watch list` | Read 3 saved targets without fetching them. | 48.5 |
| `sessions doctor` | Check 1 synthetic profile with session-only, expired and future expiry timestamps. | 54.7 |
| `eval run` | Replay the CLI catalog in a child process and compare stdout, stderr and exit code with a recording. | 111.8 |
| `media webp` | Encode the 1,280 × 640 [banner](../assets/clankutils-banner.png) with a 100 KB target (102,400 bytes). | 1,064.6 |
| `media resize` | Resize the 3,360 × 1,872 [tool sheet](../assets/brand/tool-sheet.png) to a 1,280 px wide PNG. | 357.3 |

<details>
<summary>All five wall times in milliseconds, in run order</summary>

```text
Command             Median (ms)    Samples (ms)
index build               140.5    168.4  140.5  139.4  135.2  281.0
index search               52.8    52.8  65.8  49.4  50.2  53.1
preflight scan            205.4    198.2  212.3  207.6  197.3  205.4
books import               69.9    69.9  69.5  75.3  69.8  77.1
books list                 51.8    61.8  51.8  48.8  50.6  58.5
board status               50.4    52.9  48.8  50.4  53.1  48.5
board checklist list       52.4    51.8  52.4  62.3  59.4  48.8
board digest latest        52.6    49.2  53.0  48.9  52.6  56.6
rolodex query              57.6    61.7  50.9  57.6  71.0  51.2
meter report               52.9    55.0  56.1  52.9  49.0  46.4
watch list                 48.5    48.5  49.3  59.8  47.6  43.6
sessions doctor            54.7    52.9  56.0  54.7  51.4  55.0
eval run                  111.8    107.2  110.8  130.4  147.2  111.8
media webp               1064.6    1073.4  1140.6  1027.2  1064.6  1034.6
media resize              357.3    332.7  357.3  367.6  429.1  348.0
```

</details>
