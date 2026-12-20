#!/usr/bin/env bash
# Patient Zero — one command to run everything locally.
#
#   ./dev.sh                 100k-file dataset (default)
#   PZ_FILES=5000 ./dev.sh   smaller dataset, written to data/pz_5000.db
#
# Creates .venv, installs Python + npm deps, generates the dataset if missing,
# starts the API on :8000 and the web app on :5173, waits until both are ready,
# then prints the URLs. Ctrl-C stops both servers.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"

# The host profile may put other Python installs on PYTHONPATH; keep the venv isolated.
unset PYTHONPATH

API_PORT="${PZ_API_PORT:-8000}"
WEB_PORT="${PZ_WEB_PORT:-5173}"
FILES="${PZ_FILES:-100000}"
if [ "$FILES" = "100000" ]; then
  DB="${PZ_DB:-data/patient_zero.db}"
else
  DB="${PZ_DB:-data/pz_${FILES}.db}"
fi

say() { printf '\033[1m▸ %s\033[0m\n' "$*"; }
die() { printf '\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

# ---- Python ------------------------------------------------------------------
if [ ! -x .venv/bin/python ]; then
  say "Creating .venv (Python 3.12)"
  if command -v uv >/dev/null 2>&1; then
    uv venv --python 3.12 .venv >/dev/null
  elif command -v python3.12 >/dev/null 2>&1; then
    python3.12 -m venv .venv
  else
    die "Python 3.12 not found. Install uv (https://docs.astral.sh/uv/) or python3.12."
  fi
fi
if [ ! -f .venv/.pz-installed ] || [ pyproject.toml -nt .venv/.pz-installed ]; then
  say "Installing Python dependencies"
  if command -v uv >/dev/null 2>&1; then
    uv pip install --quiet --python .venv/bin/python -r pyproject.toml --extra dev
  else
    .venv/bin/python -m pip install --quiet --upgrade pip
    # Same pins as pyproject.toml (pip cannot install a non-package project's deps directly).
    .venv/bin/python -m pip install --quiet "numpy>=2.0" "pyyaml>=6.0" "fastapi>=0.115" \
      "uvicorn[standard]>=0.30" "strawberry-graphql>=0.240" "pytest>=8" "ruff>=0.6" "httpx>=0.27"
  fi
  touch .venv/.pz-installed
fi

# ---- Data --------------------------------------------------------------------
if [ ! -f "$DB" ]; then
  say "Generating synthetic dataset ($FILES files) → $DB"
  .venv/bin/python -m generator.simulate --files "$FILES" --out "$DB"
fi

# ---- Web ---------------------------------------------------------------------
command -v npm >/dev/null 2>&1 || die "npm not found. Install Node.js 20+."
if [ ! -d web/node_modules ] || [ web/package-lock.json -nt web/node_modules/.package-lock.json ]; then
  say "Installing npm dependencies"
  (cd web && npm ci --no-audit --no-fund --loglevel=error)
fi

# ---- Servers -----------------------------------------------------------------
port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
port_busy "$API_PORT" && die "Port $API_PORT is in use. Stop the other server or set PZ_API_PORT."
port_busy "$WEB_PORT" && die "Port $WEB_PORT is in use. Stop the other server or set PZ_WEB_PORT."

mkdir -p .run
PIDS=()
cleanup() {
  trap - INT TERM EXIT
  if [ "${#PIDS[@]}" -gt 0 ]; then
    say "Stopping servers"
    kill "${PIDS[@]}" 2>/dev/null || true
    wait "${PIDS[@]}" 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

say "Starting API on :$API_PORT (log: .run/api.log)"
PZ_DB="$DB" .venv/bin/uvicorn api.main:app --host 127.0.0.1 --port "$API_PORT" \
  >.run/api.log 2>&1 &
PIDS+=($!)

say "Starting web on :$WEB_PORT (log: .run/web.log)"
(cd web && PZ_API_URL="http://127.0.0.1:$API_PORT" exec ./node_modules/.bin/vite --port "$WEB_PORT" --strictPort) \
  >.run/web.log 2>&1 &
PIDS+=($!)

wait_for() { # url label
  for _ in $(seq 1 240); do
    if curl -sf -o /dev/null --max-time 2 "$1"; then return 0; fi
    for pid in "${PIDS[@]}"; do
      kill -0 "$pid" 2>/dev/null || die "$2 exited early — see .run/*.log"
    done
    sleep 0.5
  done
  die "$2 did not become ready in 120 s — see .run/*.log"
}
wait_for "http://127.0.0.1:$API_PORT/ready" "API"
wait_for "http://localhost:$WEB_PORT/" "Web"

cat <<EOF

  Patient Zero is running.

    App        http://localhost:$WEB_PORT
    Perf lab   http://localhost:$WEB_PORT/lab
    GraphQL    http://127.0.0.1:$API_PORT/graphql   (GraphiQL in the browser)
    Dataset    $DB

  Logs in $ROOT/.run/ · Ctrl-C to stop.

EOF
wait
