#!/usr/bin/env bash
# One-time setup on the campus server: puts the DYPIU OS screen (github.com/YashKrTripathi/DYPIUOS) in /opt/dypiuos
# and keeps it current. After this, `git push` to that repo reaches every TV within a minute, with no rebuild
# of the NEXORA image and no reinstall on any TV.
#   sudo bash deploy/setup-os.sh [repo-url]
set -euo pipefail
REPO="${1:-https://github.com/YashKrTripathi/DYPIUOS.git}"
DIR="${DYPIUOS_HOST_DIR:-/opt/dypiuos}"

if [[ -d "$DIR/.git" ]]; then
  echo "==> $DIR already cloned, updating"; git -C "$DIR" pull --ff-only
else
  echo "==> Cloning $REPO into $DIR"; git clone --depth 1 "$REPO" "$DIR"
fi
chmod -R a+rX "$DIR"

# pull every minute (cheap when nothing changed); the container only reads this folder
CRON=/etc/cron.d/dypiuos-pull
echo "* * * * * root git -C $DIR pull --ff-only -q >/dev/null 2>&1 && chmod -R a+rX $DIR" > "$CRON"
chmod 644 "$CRON"

echo "==> Done. If the app container was started before this folder existed, restart it once:"
echo "    docker compose -p nexora --env-file /opt/nexora/.env up -d app"
echo "    Check: curl -I http://127.0.0.1:5000/os/"
