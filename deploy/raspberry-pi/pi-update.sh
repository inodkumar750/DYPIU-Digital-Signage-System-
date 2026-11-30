#!/usr/bin/env bash
# Installs or updates the DYPIU OS kiosk (apps, helper, launcher) on this Raspberry Pi, from the campus server.
#
# First time (or any time, on the board):
#   curl -fsSL http://<server>:5000/pi/pi-update.sh | sudo bash -s -- http://<server>:5000
# After that the board's own  DYPIU OS > Settings > Check for updates  runs the same thing.
# It keeps the paired screen, device key and your settings in /etc/dypiu-kiosk.env.
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then echo "Run with sudo."; exit 1; fi
ENVF=/etc/dypiu-kiosk.env
SERVER_URL=""; SCREEN_ID=""; DEVICE_KEY=""
# shellcheck disable=SC1090
[ -f "$ENVF" ] && . "$ENVF"
SERVER="${1:-$SERVER_URL}"
if [ -z "$SERVER" ]; then echo "Usage: sudo bash pi-update.sh http://<server>:5000"; exit 1; fi
case "$SERVER" in http://*|https://*) ;; *) SERVER="http://$SERVER";; esac
SERVER="${SERVER%/}"

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo "==> Downloading from $SERVER/pi/"
for f in setup-pi.sh dypiu-kiosk dypiu-helper dypiu-kiosk.service pi-update.sh VERSION; do
  curl -fsS -m 60 -o "$TMP/$f" "$SERVER/pi/$f" || { echo "Cannot download $f from $SERVER/pi/ (is the server updated?)"; exit 1; }
done
# A server error page must never be installed as a script
for f in setup-pi.sh dypiu-kiosk dypiu-helper pi-update.sh; do
  head -c 2 "$TMP/$f" | grep -q '#!' || { echo "$f is not a script (got an error page?). Nothing was changed."; exit 1; }
done
grep -q '\[Service\]' "$TMP/dypiu-kiosk.service" || { echo "dypiu-kiosk.service looks wrong. Nothing was changed."; exit 1; }

echo "==> Installing"
bash "$TMP/setup-pi.sh" "$SERVER" "$SCREEN_ID" "$DEVICE_KEY"
# Restart the kiosk a few seconds from now, from outside the kiosk's own process group (this script may be running inside it)
systemd-run --on-active=4 --unit="dypiu-restart-$$" systemctl restart dypiu-kiosk.service >/dev/null 2>&1 || true
echo "==> Updated to $(tr -d '\n' < "$TMP/VERSION"). The screen restarts in a few seconds."
