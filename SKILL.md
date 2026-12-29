---
name: clankutils
description: Install the clankutils local-VM CLI toolkit, whole kit or one subtool, then verify with clank doctor.
---

# clankutils

Use this skill when an assistant needs local Unix utilities on its own Linux VM: preflight checks, watchers, search, shared state, media, books, sessions, eval, or meter.

`clankutils` runs entirely on the VM filesystem. It does not call Cloudflare or any external host.

## Preconditions

1. Confirm the shell is on the assistant Linux VM.
2. Confirm Node 24+: `node -v`.
3. Confirm `git` is available.

## Choose the install path

### Whole kit

```bash
git clone https://github.com/tdonadei/clankutils.git
cd clankutils
./scripts/install.sh
```

### Single subtool

```bash
git clone https://github.com/tdonadei/clankutils.git
cd clankutils
./scripts/install.sh --only <tool>
```

`<tool>` must be one of: `preflight`, `watch`, `index`, `rolodex`, `board`, `media`, `books`, `sessions`, `eval`, `meter`.

## State home

Default:

```bash
export CLANKUTILS_HOME="$HOME/.local/share/clankutils"
```

On a shared VM, set the same `CLANKUTILS_HOME` for every assistant that should share state.

Create the directory if needed:

```bash
mkdir -p "$CLANKUTILS_HOME"
```

## PATH

```bash
export PATH="$HOME/.local/bin:$PATH"
```

Both `clank` and `clankutils` should resolve.

## Verify

```bash
clank --help
clankutils --help
clank list
clank doctor
clank doctor --json
```

`doctor` checks Node version, `node:sqlite`, `CLANKUTILS_HOME`, and optional binaries `pdftotext`, `cwebp`, and `ffmpeg`.

Success is exit code `0`. A failed required check uses exit code `3`.

## After install

- Read [docs/roadmap.md](docs/roadmap.md) for the ten planned subtools.
- Read [docs/conventions.md](docs/conventions.md) before writing a new command.
- Keep inter-bot messaging in Switchboard.
