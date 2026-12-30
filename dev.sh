#!/usr/bin/env bash
# Start everything Reishi needs with one command:
# a private MariaDB server, the Flask backend, and the Vite frontend.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

LOCAL="$ROOT/.local"
LOGS="$LOCAL/logs"
VENV="$LOCAL/venv"
MARIADB_DIR="$LOCAL/mariadb"
MARIADB_DATA="$LOCAL/mysql-data"
MARIADB_VERSION="11.4.4"

DB_HOST="127.0.0.1"
DB_PORT="${REISHI_DB_PORT:-3307}"
DB_NAME="${REISHI_DB_NAME:-reishi}"
DB_USER="${REISHI_DB_USER:-reishi}"
DB_PASSWORD="${REISHI_DB_PASSWORD:-reishi_local}"
BACKEND_PORT=5000
FRONTEND_PORT="${REISHI_FRONTEND_PORT:-3000}"

mkdir -p "$LOGS"

log() { printf '[reishi] %s\n' "$*"; }
fail() { printf '[reishi] ERROR: %s\n' "$*" >&2; exit 1; }

started_db=0
backend_pid=""
frontend_pid=""

cleanup() {
  trap - INT TERM EXIT
  [ -n "$frontend_pid" ] && kill "$frontend_pid" 2>/dev/null || true
  [ -n "$backend_pid" ] && kill "$backend_pid" 2>/dev/null || true
  if [ "$started_db" = 1 ] && [ -f "$LOCAL/mysql.pid" ]; then
    "$MARIADB_DIR/bin/mariadb-admin" --no-defaults --socket="$LOCAL/mysql.sock" -uroot shutdown 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

# 1. MariaDB binaries
if [ ! -x "$MARIADB_DIR/bin/mariadbd" ]; then
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) tarball="mariadb-$MARIADB_VERSION-linux-systemd-x86_64.tar.gz" ;;
    *) fail "This script can download MariaDB only for Linux x86_64. Install MariaDB or MySQL yourself and set DB_* in backend/.env." ;;
  esac
  log "Downloading MariaDB $MARIADB_VERSION (first run only)..."
  tmp="$LOCAL/mariadb-download.tar.gz"
  curl -fsSL -o "$tmp" "https://archive.mariadb.org/mariadb-$MARIADB_VERSION/bintar-linux-systemd-x86_64/$tarball" \
    || fail "Could not download MariaDB. Check your internet connection."
  tar -xzf "$tmp" -C "$LOCAL"
  mv "$LOCAL/mariadb-$MARIADB_VERSION-linux-systemd-x86_64" "$MARIADB_DIR"
  rm -f "$tmp"
fi

# 2. MariaDB data directory
if [ ! -d "$MARIADB_DATA/mysql" ]; then
  log "Creating local database files..."
  mkdir -p "$MARIADB_DATA"
  "$MARIADB_DIR/scripts/mariadb-install-db" --no-defaults \
    --basedir="$MARIADB_DIR" --datadir="$MARIADB_DATA" \
    --auth-root-authentication-method=normal >"$LOGS/mysql-install.log" 2>&1 \
    || fail "Could not create the database files. See .local/logs/mysql-install.log"
fi

# 3. MariaDB server
db_alive() {
  "$MARIADB_DIR/bin/mariadb-admin" --no-defaults --socket="$LOCAL/mysql.sock" -uroot ping >/dev/null 2>&1
}
if ! db_alive; then
  log "Starting MariaDB on port $DB_PORT..."
  "$MARIADB_DIR/bin/mariadbd" --no-defaults \
    --basedir="$MARIADB_DIR" --datadir="$MARIADB_DATA" \
    --port="$DB_PORT" --bind-address="$DB_HOST" \
    --socket="$LOCAL/mysql.sock" --pid-file="$LOCAL/mysql.pid" \
    --log-error="$LOGS/mysql.log" --skip-name-resolve \
    >/dev/null 2>&1 &
  started_db=1
  for _ in $(seq 1 30); do
    db_alive && break
    sleep 1
  done
  db_alive || fail "MariaDB did not start. See .local/logs/mysql.log"
fi

# 4. Database and user
"$MARIADB_DIR/bin/mariadb" --no-defaults --socket="$LOCAL/mysql.sock" -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'$DB_HOST' IDENTIFIED BY '$DB_PASSWORD';
GRANT ALL PRIVILEGES ON \`$DB_NAME\`.* TO '$DB_USER'@'$DB_HOST';
FLUSH PRIVILEGES;
SQL

# 5. Backend settings (backend/.env is private and ignored by git)
if [ ! -f "$ROOT/backend/.env" ]; then
  log "Writing backend/.env with local database settings..."
  cat >"$ROOT/backend/.env" <<EOF
DB_HOST=$DB_HOST
DB_PORT=$DB_PORT
DB_USER=$DB_USER
DB_PASSWORD=$DB_PASSWORD
DB_NAME=$DB_NAME

SECRET_KEY=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
JWT_SECRET_KEY=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
EOF
fi

# 6. Python packages
if [ ! -x "$VENV/bin/python" ]; then
  log "Creating Python environment..."
  python3 -m venv "$VENV"
fi
if ! "$VENV/bin/python" -c "import flask, flask_socketio, flask_jwt_extended, mysql.connector, dotenv" >/dev/null 2>&1; then
  log "Installing Python packages..."
  "$VENV/bin/pip" install -q -r "$ROOT/requirements.txt" || fail "Could not install Python packages."
fi

# 7. Backend
if curl -fsS -o /dev/null "http://127.0.0.1:$BACKEND_PORT/api/users" 2>/dev/null; then
  log "Backend is already running on port $BACKEND_PORT."
else
  log "Starting backend on port $BACKEND_PORT..."
  (cd "$ROOT/backend" && nohup "$VENV/bin/python" app.py >"$LOGS/backend.log" 2>&1 & echo $! >"$LOGS/backend.pid")
  backend_pid="$(cat "$LOGS/backend.pid")"
  ready=0
  for _ in $(seq 1 30); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$BACKEND_PORT/api/users" 2>/dev/null || true)"
    if [ "$code" != "000" ] && [ -n "$code" ]; then ready=1; break; fi
    sleep 1
  done
  [ "$ready" = 1 ] || fail "Backend did not start. See .local/logs/backend.log"
fi

# 8. Frontend
if [ ! -d "$ROOT/frontend/node_modules" ]; then
  log "Installing frontend packages..."
  (cd "$ROOT/frontend" && npm ci >"$LOGS/npm-install.log" 2>&1) || fail "npm ci failed. See .local/logs/npm-install.log"
fi
if curl -fsS -o /dev/null "http://127.0.0.1:$FRONTEND_PORT/" 2>/dev/null; then
  log "Frontend is already running on port $FRONTEND_PORT."
else
  log "Starting frontend on port $FRONTEND_PORT..."
  (cd "$ROOT/frontend" && nohup npm run dev -- --host 0.0.0.0 --port "$FRONTEND_PORT" >"$LOGS/frontend.log" 2>&1 & echo $! >"$LOGS/frontend.pid")
  frontend_pid="$(cat "$LOGS/frontend.pid")"
  ready=0
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null "http://127.0.0.1:$FRONTEND_PORT/" 2>/dev/null; then ready=1; break; fi
    sleep 1
  done
  [ "$ready" = 1 ] || fail "Frontend did not start. See .local/logs/frontend.log"
fi

log "Reishi is running."
log "Open:      http://localhost:$FRONTEND_PORT"
log "Backend:   http://localhost:$BACKEND_PORT (API)"
log "Database:  MariaDB on 127.0.0.1:$DB_PORT, database '$DB_NAME'"
log "Logs:      .local/logs/"
log "Press Ctrl+C to stop the backend and frontend."

if [ -n "$frontend_pid" ] || [ -n "$backend_pid" ]; then
  wait
fi
