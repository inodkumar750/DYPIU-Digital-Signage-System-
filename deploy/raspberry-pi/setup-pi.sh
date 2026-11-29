#!/usr/bin/env bash
# DYPIU OS on a Raspberry Pi (HDMI LED board / any screen).
#
# Turns a fresh Raspberry Pi OS (Bookworm, Lite or Desktop) into a kiosk that shows the same DYPIU OS screen and
# NEXORA signage as the TVs: a minimal Wayland compositor (cage) runs Chromium full-screen on the campus server's
# /os/pi.html page. The page comes from the server, so updating the DYPIUOS repo updates every board.
#
# Usage (on the Pi, as the normal user, with internet access):
#   sudo bash setup-pi.sh http://10.100.0.39:5000 [SCREEN_ID] [DEVICE_KEY]
# Without SCREEN_ID the board shows a pairing code; pair it in the NEXORA CMS (Screens).
set -euo pipefail

SERVER="${1:-}"; SCREEN_ID="${2:-}"; DEVICE_KEY="${3:-}"
if [ "$(id -u)" -ne 0 ]; then echo "Run with sudo."; exit 1; fi
if [ -z "$SERVER" ]; then echo "Usage: sudo bash setup-pi.sh http://<server>:5000 [SCREEN_ID] [DEVICE_KEY]"; exit 1; fi
case "$SERVER" in http://*|https://*) ;; *) SERVER="http://$SERVER";; esac
SERVER="${SERVER%/}"
KIOSK_USER="${SUDO_USER:-pi}"
id "$KIOSK_USER" >/dev/null 2>&1 || { echo "User '$KIOSK_USER' not found."; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "==> Installing packages (cage, chromium, fonts)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends cage chromium fonts-noto-core fonts-noto-color-emoji curl || \
  apt-get install -y --no-install-recommends cage chromium-browser fonts-noto-core fonts-noto-color-emoji curl

CHROMIUM="$(command -v chromium || command -v chromium-browser)"

echo "==> Writing /etc/dypiu-kiosk.env"
cat > /etc/dypiu-kiosk.env <<EOF
# DYPIU OS kiosk settings. Edit, then: sudo systemctl restart dypiu-kiosk
SERVER_URL=$SERVER
SCREEN_ID=$SCREEN_ID
DEVICE_KEY=$DEVICE_KEY
CHROMIUM=$CHROMIUM
# Extra Chromium flags, e.g. --force-device-scale-factor=1.5 for a very high-resolution board
EXTRA_FLAGS=
EOF
chmod 640 /etc/dypiu-kiosk.env
chgrp "$KIOSK_USER" /etc/dypiu-kiosk.env 2>/dev/null || true

echo "==> Installing the launcher"
install -m 755 "$HERE/dypiu-kiosk" /usr/local/bin/dypiu-kiosk

echo "==> Installing the service"
sed "s/__KIOSK_USER__/$KIOSK_USER/g" "$HERE/dypiu-kiosk.service" > /etc/systemd/system/dypiu-kiosk.service
systemctl daemon-reload
systemctl disable --now getty@tty1.service >/dev/null 2>&1 || true
systemctl enable dypiu-kiosk.service
# Boot straight into the kiosk, never into a login prompt
systemctl set-default graphical.target >/dev/null 2>&1 || true

echo "==> Nightly restart at 04:00 (keeps a board that runs for months healthy)"
echo "0 4 * * * root /sbin/reboot" > /etc/cron.d/dypiu-nightly-reboot
chmod 644 /etc/cron.d/dypiu-nightly-reboot

echo
echo "Done. Reboot now:  sudo reboot"
echo "  Server : $SERVER"
echo "  Screen : ${SCREEN_ID:-(not set - the board will show a pairing code)}"
echo "  Staff menu: plug in a keyboard and press Y (PIN), or open /os/ settings from the CMS-set PIN."
