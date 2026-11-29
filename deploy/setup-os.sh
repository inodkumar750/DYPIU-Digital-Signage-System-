#!/usr/bin/env bash
# One-time setup on the campus server: puts the DYPIU OS screen (github.com/YashKrTripathi/DYPIUOS, private) in /opt/dypiuos
# and keeps it current. After this, `git push` to that repo reaches every TV within a minute, with no rebuild
# of the NEXORA image and no reinstall on any TV.
#
#   sudo bash deploy/setup-os.sh           # run once: creates a read-only deploy key and prints it, then stops
#   (add the printed key in GitHub: DYPIUOS repo > Settings > Deploy keys > Add deploy key, leave "write access" OFF)
#   sudo bash deploy/setup-os.sh           # run again: clones the repo and starts the once-a-minute pull
set -euo pipefail
DIR="${DYPIUOS_HOST_DIR:-/opt/dypiuos}"
SLUG="${DYPIUOS_REPO:-YashKrTripathi/DYPIUOS}"
KEY=/root/.ssh/dypiuos_deploy
HOSTALIAS=github-dypiuos
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)."; exit 1; }

mkdir -p /root/.ssh && chmod 700 /root/.ssh
if [[ ! -f "$KEY" ]]; then
  ssh-keygen -t ed25519 -N "" -C "dypiuos-deploy@$(hostname)" -f "$KEY" >/dev/null
  echo "Created a new deploy key."
fi
if ! grep -q "^Host $HOSTALIAS\$" /root/.ssh/config 2>/dev/null; then
  cat >> /root/.ssh/config <<EOF

Host $HOSTALIAS
  HostName github.com
  User git
  IdentityFile $KEY
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
EOF
  chmod 600 /root/.ssh/config
fi

REPO="git@$HOSTALIAS:$SLUG.git"
if [[ ! -d "$DIR/.git" ]]; then
  if ! GIT_SSH_COMMAND="ssh -o BatchMode=yes" git ls-remote "$REPO" >/dev/null 2>&1; then
    echo
    echo "GitHub does not accept the key yet. Add this as a READ-ONLY deploy key:"
    echo "  https://github.com/$SLUG/settings/keys/new"
    echo
    cat "$KEY.pub"
    echo
    echo "Then run this script again."
    exit 0
  fi
  mkdir -p "$DIR"
  echo "==> Cloning $SLUG into $DIR"
  git clone --depth 1 "$REPO" "$DIR"
else
  echo "==> $DIR already cloned, updating"; git -C "$DIR" pull --ff-only
fi
chmod -R a+rX "$DIR"

# pull every minute (cheap when nothing changed); the container only reads this folder
CRON=/etc/cron.d/dypiuos-pull
echo "* * * * * root git -C $DIR pull --ff-only -q >/dev/null 2>&1 && chmod -R a+rX $DIR" > "$CRON"
chmod 644 "$CRON"

echo "==> Done. Check: curl -I http://127.0.0.1:5000/os/   (200 = live; 503 = restart the app container once)"
