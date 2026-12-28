#!/usr/bin/env bash
# Bring up the e2e stack the responsive sweep runs against: its OWN database, backend and Vite, never the dev ones.
#
#   bash scripts/e2e-up.sh                  # slot 0: backend :8001, Vite :5174, database dnd_app_e2e
#   E2E_SLOT=2 bash scripts/e2e-up.sh       # slot 2: backend :8021, Vite :5194, database dnd_app_e2e_2
#   bash scripts/e2e-up.sh --reseed-system  # also re-run the compendium seeds (classes, spells, feats, items)
#   bash scripts/e2e-up.sh --down           # stop this slot's servers and exit
#   bash scripts/e2e-up.sh --lan            # also reachable from a phone on the same Wi-Fi (real-device checks):
#                                           #   both servers listen on every interface, the app calls the API by this
#                                           #   PC's LAN address, and CORS allows that origin. Still the e2e data only.
#   E2E_SIGNUP_CODE=x bash scripts/e2e-up.sh  # registering needs the code "x", as in production (default: open)
#   E2E_FEEDBACK_KEY_HASH=... E2E_FEEDBACK_KEY_EXPIRES=2027-03-31 bash scripts/e2e-up.sh
#                                           # turns on the feedback helper's routes for a test key (values from
#                                           #   backend/make_feedback_key.py; the hash, never the key). Default: off
#   bash scripts/e2e-up.sh --rules-off      # serve it as production is served for now: no D&D rules (docs/deployment.md ›
#                                           #   Rules left out). The data is still built with them. Sweep only world pages.
#
# One slot per git worktree lets parallel sessions sweep at once (docs/tickets/responsive-design.md › Running in
# parallel). The database URL comes ONLY from `seed_e2e.py --print-url`, which refuses any name but *_e2e / *_e2e_<n>
# on a local host, so this script can never reach the dev database (Robert's Yaara demo data) or dnd_app_test.
#
# Kill-first, like the restart scripts, but ONLY this slot's two ports: never every python process (that is
# restart-backend.sh's job, and it would take down other slots and the dev backend).
#
# The e2e data (accounts, the world, characters) is rebuilt from scratch on every run; the compendium is seeded once
# per database (a new slot copies slot 0's). Run from anywhere in the repo.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SLOT="${E2E_SLOT:-0}"
case "$SLOT" in ''|*[!0-9]*) echo "E2E_SLOT must be a whole number, got '$SLOT'" >&2; exit 1 ;; esac
BACKEND_PORT=$((8001 + 10 * SLOT))
VITE_PORT=$((5174 + 10 * SLOT))
LOG_DIR="${TMPDIR:-/tmp}/dnd-e2e-slot-$SLOT"
mkdir -p "$LOG_DIR"

RESEED_SYSTEM=0
DOWN=0
LAN=0
RULES=true
for arg in "$@"; do
  case "$arg" in
    --reseed-system) RESEED_SYSTEM=1 ;;
    --down) DOWN=1 ;;
    --lan) LAN=1 ;;
    --rules-off) RULES=false ;;
    *) echo "unknown option: $arg" >&2; exit 1 ;;
  esac
done

stop_slot() {
  powershell -NoProfile -Command "
    Get-NetTCPConnection -LocalPort $BACKEND_PORT,$VITE_PORT -State Listen -ErrorAction SilentlyContinue |
      Select-Object -ExpandProperty OwningProcess -Unique |
      ForEach-Object { Stop-Process -Id \$_ -Force -ErrorAction SilentlyContinue }
  " || true
}

echo "E2E slot $SLOT — stopping anything on :$BACKEND_PORT and :$VITE_PORT ..."
stop_slot
if [ "$DOWN" = 1 ]; then echo "Stopped."; exit 0; fi

cd "$REPO_ROOT/backend"
source venv/Scripts/activate
export E2E_SLOT="$SLOT"

# The ONE source of the URL, with the *_e2e refusal inside it. Never echoed: it carries the password.
E2E_URL="$(python seed_e2e.py --print-url)"
python seed_e2e.py --ensure-db

export DATABASE_URL="$E2E_URL"
export SIGNUP_CODE=  # the seed registers its accounts; never inherit a code from backend/.env
echo "Applying migrations ..."
alembic upgrade head

HAS_CLASSES="$(python -c "
from sqlalchemy import create_engine, text
import os
with create_engine(os.environ['DATABASE_URL']).connect() as c:
    print(c.execute(text('SELECT count(*) FROM character_classes')).scalar())
")"
if [ "$RESEED_SYSTEM" = 1 ] || [ "$HAS_CLASSES" = "0" ]; then
  echo "Seeding the compendium (the spell and item seeds download from dnd5eapi.co; a few minutes) ..."
  for s in seed_classes seed_spells seed_artificer_spells seed_phb_spells seed_feats seed_items seed_starting_items; do
    echo "  $s"
    python "$s.py" > "$LOG_DIR/$s.log" 2>&1 || { tail -20 "$LOG_DIR/$s.log" >&2; exit 1; }
  done
fi

echo "Building the e2e world ..."
python seed_e2e.py

UPLOADS_DIR="$(python -c "import seed_e2e; print(seed_e2e.uploads_dir_for_slot($SLOT))")"

API_HOST=localhost
ORIGINS="http://localhost:$VITE_PORT"
BIND_ARGS=()
VITE_BIND_ARGS=()
if [ "$LAN" = 1 ]; then
  # The IPv4 address of the interface that holds the default route, i.e. the Wi-Fi/Ethernet one.
  LAN_IP="$(powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object { \$_.IPv4DefaultGateway -and \$_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress" | tr -d '\r')"
  [ -n "$LAN_IP" ] || { echo "ERROR: could not find this PC's LAN address" >&2; exit 1; }
  API_HOST="$LAN_IP"
  ORIGINS="$ORIGINS,http://$LAN_IP:$VITE_PORT"
  BIND_ARGS=(--host 0.0.0.0)
  VITE_BIND_ARGS=(--host)
fi

echo "Starting the backend on http://$API_HOST:$BACKEND_PORT ..."
DATABASE_URL="$E2E_URL" UPLOADS_DIR="$UPLOADS_DIR" STORAGE_BACKEND=local EMAIL_BACKEND=console ADMIN_NOTIFY_EMAIL= \
  ALLOWED_ORIGINS="$ORIGINS" API_DOCS=false RULES_ENABLED="$RULES" SIGNUP_CODE="${E2E_SIGNUP_CODE:-}" \
  FEEDBACK_KEY_HASH="${E2E_FEEDBACK_KEY_HASH:-}" FEEDBACK_KEY_EXPIRES="${E2E_FEEDBACK_KEY_EXPIRES:-}" \
  nohup uvicorn main:app "${BIND_ARGS[@]}" --port "$BACKEND_PORT" > "$LOG_DIR/backend.log" 2>&1 &
disown

echo "Starting Vite on http://$API_HOST:$VITE_PORT ..."
cd "$REPO_ROOT/frontend"
VITE_API_URL="http://$API_HOST:$BACKEND_PORT" VITE_RULES_ENABLED="$RULES" nohup npx vite "${VITE_BIND_ARGS[@]}" --port "$VITE_PORT" --strictPort > "$LOG_DIR/vite.log" 2>&1 &
disown

for _ in $(seq 1 60); do
  sleep 1
  if curl -s -o /dev/null --max-time 2 "http://localhost:$BACKEND_PORT/health" \
     && curl -s -o /dev/null --max-time 2 "http://localhost:$VITE_PORT/"; then
    echo "E2E slot $SLOT is up: app http://$API_HOST:$VITE_PORT  (API :$BACKEND_PORT, logs $LOG_DIR)"
    exit 0
  fi
done
echo "ERROR: the e2e stack did not come up within 60s. Logs: $LOG_DIR" >&2
exit 1
