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

echo "==> Installing the apps (Python helper, Bluetooth manager and Bluetooth audio)"
apt-get install -y --no-install-recommends python3 bluez blueman || echo "WARNING: could not install bluez/blueman: the Bluetooth app will be missing."
# Bluetooth speakers / headphones: PipeWire's Bluetooth support (Raspberry Pi OS Desktop already has most of it)
apt-get install -y --no-install-recommends pipewire pipewire-pulse wireplumber libspa-0.2-bluetooth >/dev/null 2>&1 || true
# Settings tab controls: pactl (sound output + volume) and the Wi-Fi manager window. Both are optional.
apt-get install -y --no-install-recommends pulseaudio-utils || echo "WARNING: pactl missing: sound output / volume controls will not work."
# The Wi-Fi manager window is a large download (about 100 packages) that can stall on a slow link, so it is a separate step:
# after the install run:  sudo apt-get install -y --no-install-recommends -o Acquire::Retries=5 network-manager-gnome
# (or set INSTALL_WIFI_APP=1 for this script). Wi-Fi can still be switched on/off from Settings meanwhile.
if [ "${INSTALL_WIFI_APP:-0}" = "1" ]; then
  apt-get install -y --no-install-recommends -o Acquire::Retries=5 -o Acquire::http::Timeout=30 network-manager-gnome || echo "WARNING: Wi-Fi manager not installed: the Wi-Fi app will be missing."
fi
# Dark look for the GTK apps (Bluetooth, Wi-Fi)
apt-get install -y --no-install-recommends gnome-themes-extra >/dev/null 2>&1 || true
systemctl enable --now bluetooth >/dev/null 2>&1 || true
usermod -aG bluetooth,audio,video "$KIOSK_USER" 2>/dev/null || true

echo "==> Writing /etc/dypiu-kiosk.env"
OLD_ENV=""; [ -f /etc/dypiu-kiosk.env ] && OLD_ENV="$(cat /etc/dypiu-kiosk.env)"
cat > /etc/dypiu-kiosk.env <<EOF
# DYPIU OS kiosk settings. Edit, then: sudo systemctl restart dypiu-kiosk
SERVER_URL=$SERVER
SCREEN_ID=$SCREEN_ID
DEVICE_KEY=$DEVICE_KEY
CHROMIUM=$CHROMIUM
# Extra Chromium flags, e.g. --force-device-scale-factor=1.5 for a very high-resolution board
EXTRA_FLAGS=
# Apps tab: an opened app closes by itself after this many minutes, so an unattended board returns to signage
APP_TIMEOUT_MIN=20
# Apps open in dark mode (Chromium + GTK). DARK_MODE=0 turns it off
DARK_MODE=1
# YOUTUBE_URL=https://www.youtube.com
# BROWSER_URL=https://www.google.com
EOF
# An update must not lose what was set by hand
for key in EXTRA_FLAGS APP_TIMEOUT_MIN YOUTUBE_URL BROWSER_URL DARK_MODE; do
  line="$(printf '%s\n' "$OLD_ENV" | grep -E "^$key=" | tail -n1 || true)"
  if [ -n "$line" ]; then
    grep -vE "^#? ?$key=" /etc/dypiu-kiosk.env > /etc/dypiu-kiosk.env.new || true
    printf '%s\n' "$line" >> /etc/dypiu-kiosk.env.new
    mv /etc/dypiu-kiosk.env.new /etc/dypiu-kiosk.env
  fi
done
chmod 640 /etc/dypiu-kiosk.env
chgrp "$KIOSK_USER" /etc/dypiu-kiosk.env 2>/dev/null || true

echo "==> Installing the launcher"
install -m 755 "$HERE/dypiu-kiosk" /usr/local/bin/dypiu-kiosk
install -m 755 "$HERE/dypiu-helper" /usr/local/bin/dypiu-helper
# One-click updates from DYPIU OS > Settings: the kiosk user may run exactly this root script and nothing else
install -d -m 755 /usr/local/share/dypiu-pi
[ -f "$HERE/VERSION" ] && install -m 644 "$HERE/VERSION" /usr/local/share/dypiu-pi/VERSION
[ -f "$HERE/pi-update.sh" ] && install -m 755 "$HERE/pi-update.sh" /usr/local/sbin/dypiu-pi-update
echo "$KIOSK_USER ALL=(root) NOPASSWD: /usr/local/sbin/dypiu-pi-update" > /etc/sudoers.d/dypiu-pi-update
chmod 440 /etc/sudoers.d/dypiu-pi-update
visudo -cf /etc/sudoers.d/dypiu-pi-update >/dev/null 2>&1 || { echo "WARNING: sudoers rule rejected, one-click updates disabled"; rm -f /etc/sudoers.d/dypiu-pi-update; }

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
