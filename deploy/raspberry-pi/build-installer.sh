#!/usr/bin/env bash
# Builds dypiu-pi-install.sh: ONE self-contained file (all the Pi files packed inside) to copy onto the SD card.
# Run after changing anything in this folder:   bash deploy/raspberry-pi/build-installer.sh
set -euo pipefail
cd "$(dirname "$0")"
FILES="setup-pi.sh dypiu-kiosk dypiu-helper dypiu-kiosk.service pi-update.sh VERSION"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
for f in $FILES; do tr -d '\r' < "$f" > "$TMP/$f"; done
OUT=dypiu-pi-install.sh
{
cat <<'HEAD'
#!/usr/bin/env bash
# DYPIU OS installer for a Raspberry Pi board: apps (YouTube, Web Browser, Bluetooth), kiosk launcher and the board's
# one-click updater, all inside this one file.
#
#   1. Copy this file to the SD card's boot drive (the small drive Windows shows as "bootfs").
#   2. Put the card in the Pi. On the Pi (keyboard: Ctrl+Alt+F2 for a terminal, or any terminal window):
#        sudo bash /boot/firmware/dypiu-pi-install.sh
#      (older Raspberry Pi OS: /boot/dypiu-pi-install.sh)
# It keeps the paired screen, device key and settings of an existing install. The Pi needs internet once for the
# Bluetooth / Python packages; without it the rest still installs and the Bluetooth app is simply missing.
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then echo "Run with sudo:  sudo bash $0"; exit 1; fi
ENVF=/etc/dypiu-kiosk.env
SERVER_URL=""; SCREEN_ID=""; DEVICE_KEY=""
# shellcheck disable=SC1090
[ -f "$ENVF" ] && . "$ENVF"
SERVER="${1:-${SERVER_URL:-http://10.100.0.39:5000}}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
sed -n '/^__PAYLOAD__$/,$p' "$0" | tail -n +2 | base64 -d | tar xz -C "$TMP"
echo "==> Installing DYPIU OS $(tr -d '\n' < "$TMP/VERSION") for $SERVER"
bash "$TMP/setup-pi.sh" "$SERVER" "$SCREEN_ID" "$DEVICE_KEY"
systemd-run --on-active=4 --unit="dypiu-restart-$$" systemctl restart dypiu-kiosk.service >/dev/null 2>&1 || true
echo "==> Done. The screen restarts in a few seconds (or run: sudo reboot)."
exit 0
__PAYLOAD__
HEAD
tar czf - -C "$TMP" $FILES | base64 -w0
echo
} > "$OUT"
chmod 755 "$OUT"
echo "Built $OUT ($(wc -c < "$OUT") bytes)"
