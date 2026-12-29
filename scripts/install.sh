#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PREFIX="${HOME}/.local"
BIN_DIR="${PREFIX}/bin"
HOME_DIR="${CLANKUTILS_HOME:-${PREFIX}/share/clankutils}"
ONLY=""

TOOLS="preflight watch index rolodex board media books sessions eval meter"

usage() {
  cat <<'EOF'
Usage: scripts/install.sh [--only <tool>]

Install clank and clankutils into ~/.local/bin.

  --only <tool>  Install the core CLI and clank-<tool> for one subtool
  -h, --help     Show this help

Tools: preflight watch index rolodex board media books sessions eval meter
EOF
}

valid_tool() {
  local needle="$1"
  local tool
  for tool in $TOOLS; do
    if [[ "$tool" == "$needle" ]]; then
      return 0
    fi
  done
  return 1
}

need_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "Node 24+ is required" >&2
    exit 1
  fi
  local major
  major="$(node -p "process.versions.node.split('.')[0]")"
  if [[ "$major" -lt 24 ]]; then
    echo "Node 24+ is required (found $(node -v))" >&2
    exit 1
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --only)
      if [[ $# -lt 2 ]]; then
        echo "missing tool for --only" >&2
        usage >&2
        exit 2
      fi
      ONLY="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ -n "$ONLY" ]] && ! valid_tool "$ONLY"; then
  echo "unknown tool: $ONLY" >&2
  exit 2
fi

need_node
cd "$ROOT"

if [[ -f package-lock.json ]]; then
  npm ci
else
  npm install
fi
npm run build

mkdir -p "$BIN_DIR" "$HOME_DIR"
ln -sfn "$ROOT/dist/clank.mjs" "$BIN_DIR/clank"
ln -sfn "$ROOT/dist/clank.mjs" "$BIN_DIR/clankutils"

link_tool() {
  ln -sfn "$ROOT/dist/clank.mjs" "$BIN_DIR/clank-$1"
}

if [[ -n "$ONLY" ]]; then
  printf '%s\n' "$ONLY" > "$HOME_DIR/install-only"
  link_tool "$ONLY"
  echo "Installed core CLI and clank-$ONLY for subtool '$ONLY'."
  echo "See docs/roadmap.md for the one-PR scope."
else
  rm -f "$HOME_DIR/install-only"
  for tool in $TOOLS; do
    link_tool "$tool"
  done
  echo "Installed clank, clankutils, and clank-<tool> links into $BIN_DIR"
  echo "Run: clank list"
fi

echo "CLANKUTILS_HOME=$HOME_DIR"
echo "Run: clank doctor"
