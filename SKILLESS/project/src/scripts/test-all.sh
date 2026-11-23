#!/usr/bin/env bash
# Runs typecheck + tests for every package (core, backend, app) locally (TR-11).
# Usage: bash src/scripts/test-all.sh [--install] [--web]
#   --install  run `npm ci` in each package first (default: only if node_modules is missing)
#   --web      also build the static web export of the app (expo export)
set -euo pipefail

SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALL=0
WEB=0
for arg in "$@"; do
  case "$arg" in
    --install) INSTALL=1 ;;
    --web) WEB=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

step() { printf '\n==> %s\n' "$*"; }

for pkg in core backend app; do
  dir="$SRC_DIR/$pkg"
  if [[ $INSTALL -eq 1 || ! -d "$dir/node_modules" ]]; then
    step "$pkg: npm ci"
    (cd "$dir" && npm ci --no-audit --no-fund)
  fi
done

step "core: typecheck";    (cd "$SRC_DIR/core" && npm run --silent typecheck)
step "core: test";         (cd "$SRC_DIR/core" && npm test --silent)
step "core: build";        (cd "$SRC_DIR/core" && npm run --silent build)

step "backend: typecheck"; (cd "$SRC_DIR/backend" && npm run --silent typecheck)
step "backend: test";      (cd "$SRC_DIR/backend" && npm test --silent)
step "backend: build";     (cd "$SRC_DIR/backend" && npm run --silent build)

step "app: typecheck";     (cd "$SRC_DIR/app" && npm run --silent typecheck)
step "app: test";          (cd "$SRC_DIR/app" && CI=true npx jest --maxWorkers=2)

# Optional end-to-end package (app client against the real backend), if present.
if [[ -f "$SRC_DIR/e2e/package.json" ]]; then
  if [[ ! -d "$SRC_DIR/e2e/node_modules" ]]; then (cd "$SRC_DIR/e2e" && npm ci --no-audit --no-fund); fi
  step "e2e: test";        (cd "$SRC_DIR/e2e" && npm test --silent)
fi

if [[ $WEB -eq 1 ]]; then
  step "app: web export";  (cd "$SRC_DIR/app" && npx expo export --platform web --output-dir dist-web)
fi

printf '\nAll checks passed.\n'
