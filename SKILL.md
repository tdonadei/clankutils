---
name: clankutils
description: Help a user choose, install and verify optional clank tools on an agent's Linux VM.
---

# Set up clank on your VM

> Install the clankutils npm CLI on your VM, run clank and follow clank guide, ask what I need, then install only the tools I approve and report what you verified.

A fresh CLI comes with this guide and an offline catalog. Installing no tools is a valid outcome. Never treat an example, a recommendation or a missing dependency as consent.

## 1. Check the VM

Work in the intended user's shell on the VM. Check whether the home directory persists across resets. Run these commands separately so you can see which one failed.

```sh
node -v
npm -v
command -v clank
```

Expect Node v24 or newer and an npm version number. If either is missing or Node is too old, stop and arrange a supported runtime with the user. Use a trusted PATH. If clank already resolves, check its version and help before replacing anything.

If the CLI itself was requested and is missing, run `npm install -g clankutils`. For a read-only global prefix or EACCES, use a user prefix without sudo.

```sh
npm install -g --prefix "$HOME/.local" clankutils
export PATH="$HOME/.local/bin:$PATH"
```

Keep that PATH for future shells. Then run the following.

```sh
command -v clank
clank --version
clankutils --version
clank
clank guide
clank doctor --json
clank list --json
clank catalog --json
```

- Both aliases should print the same version (initially `0.1.0`). The first instruction from `clank` points here. If you see the old bundled CLI, check `type -a clank` and put the intended prefix's bin directory first.
- Expect doctor to exit 0 with `ok: true`. Check `data.node`, `data.sqlite` and `data.home.path`. Exit 3 with `check_failed` means a required check failed. Check the Node build and write access. Ask before changing the data home. Rerun doctor.
- `list` returns installed versions in `data.tools` (initially `[]`). The offline `catalog` has ten entries even on a new VM. Each includes `useWhen`, `skipWhen`, `data`, `privacy`, `helpers`, `examples`, `installed` and `version` (null when absent). Catalog membership does not guarantee a release on npm. Read `clank catalog` for the same details in text.

## 2. Ask before choosing

Use what the user already told you. Ask only the questions still needed.

- Which one or two tasks do you repeat most often?
- What files or sites are involved? What must stay private or never be stored?
- Who shares this VM, and what already works well enough to keep?

Keep the discussion at the level of tasks. Never ask for tokens, cookie values, statements or contact lists to decide what to install.

## 3. Recommend a small set and wait

Match each need to the catalog. Prefer one useful tool. Skip duplicates, hypothetical needs and features the user cannot use on this VM. Mention any existing installation, the relevant helpers, data location, retention and network access. Offer to leave everything as it is.

For example, “You lose track of unfinished tasks between sessions. Board can keep a checklist and notes in your VM's data directory. Anyone sharing it can read them. It needs no extra system helper. May I install board?”

Wait for approval of the exact names. Installing a tool never grants permission to import files, inspect browser stores, run saved commands, contact sites, install system software or set up services. Ask separately for those actions. If the answer is no or unclear, leave the tools alone.

## 4. Install only the approved names

Use the bare names from the catalog. Pick the matching command, replacing the examples with the approved set.

```sh
clank install board --json
clank install board index --json
```

Only if the user explicitly asks for every tool, use `clank install --all --json`. Commands never prompt. Clank asks npm for compatible `@clankutils/<name>@^0.1.0` releases with lifecycle scripts disabled. It keeps code under `~/.local/lib/clankutils`. A separate global install of a standalone tool does not register it with clank.

Expect exit 0 and a row per tool in `data.results`, for example `{"name":"board","status":"installed","version":"0.1.0"}`. Repeating the install returns `already installed` without downloading it again.

- Exit 2 means bad arguments. Check spelling against `clank catalog`. Never pass a URL, path, version, npm package name or extra npm flag.
- Exit 1 can mean partial success. Inspect `error.message` and each row in `data.results`, then run `clank list --json`. Keep successful installs. If a package is unavailable, tell the user and leave it for later. Never substitute another package.
- For other npm errors, check `npm -v`, connectivity to registry.npmjs.org, free space and write access under the user's home. Retry just the failed, approved names after fixing the cause. Keep TLS and script protections enabled.

## 5. Verify without touching private records

```sh
clank list --json
clank doctor --json
clank board --help --json
```

Check each approved name and version in the list and doctor's `data.tools`. Replace board with each installed name. Help should exit 0 and describe the tool's commands. If you get `not_installed` (exit 2), check that you are the same VM user, compare `clank list` and follow the install hint only with approval.

Inspect `data.binaries` for helpers relevant to installed tools. A missing optional helper or a false `capability.ok` can leave doctor green. Read its `detail` for the package or feature to get. Ask before adding it, skip unused features, and rerun doctor after changes. For example, index can search text without Poppler. PDFs require `pdftotext`.

For an approved board smoke test, isolate sample data in a fresh directory.

```sh
demo=$(mktemp -d) && CLANKUTILS_HOME="$demo" clank board status --json
```

Expect `ok: true`, `tool: "board"`, zero `data.open_items` and `data.artifact_count`, and null `data.latest_digest_at`. This creates a test database in the temporary directory. Avoid running catalog examples blindly. Some write data, read sensitive files or make network requests.

For any command with `--json`, read the single stdout object and the process status. Success includes `tool`, `data` and `meta.duration_ms`. Failure includes `error.code`, `error.message` and `error.hint`. Exit 0 means success, 1 a runtime failure, 2 a usage problem, and 3 a finding or failed check. On 3, read the report even when `ok` is true. Put tool options before a literal `--`.

## 6. Report and revisit

Report installed names and versions, what you verified, skipped or unavailable tools and any remaining helper limitations. Say where records live and how to revisit the choice. Keep sensitive paths and data out of shared reports.

By default data lives in `~/.local/share/clankutils`. An existing `CLANKUTILS_HOME` overrides that path. Preserve it. Sharing this directory can expose every tool's records, including financial originals, contact notes and browser health metadata. Changing it hides existing records from that shell without moving them.

With approval, use the following commands later.

| Goal | Command | Check |
| --- | --- | --- |
| Add a previously skipped tool | `clank install index` | Confirm its version with `clank list` and run `clank index --help`. |
| Update one or several | `clank update board index` | Check each version or `up to date`, then rerun help and doctor. |
| Update all installed tools | `clank update` | Compare `clank list` before and after. Skipped tools stay absent. |
| Remove one or several | `clank remove board index` | Confirm absence with `clank list`. Repeating removal is safe. |

Removal keeps the data, including sensitive copies. Reinstalling under the same data home makes existing records available again. Handle any request to erase data separately.
