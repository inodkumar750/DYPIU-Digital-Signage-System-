#!/usr/bin/env bash
# One-time setup on the campus server for the DYPIU OS screen (private repo YashKrTripathi/DYPIUOS).
# Installs a second GitHub Actions runner for that repo. On every push the repo's workflow copies the files
# into /opt/dypiuos, which the NEXORA container serves at /os/ for the TVs. No deploy keys, no cron.
#
#   sudo bash setup-os-runner.sh <RUNNER_REGISTRATION_TOKEN>
# Token: GitHub > DYPIUOS repo > Settings > Actions > Runners > New self-hosted runner (valid about 1 hour).
set -euo pipefail
TOKEN="${1:?usage: sudo bash setup-os-runner.sh <RUNNER_REGISTRATION_TOKEN>}"
REPO_URL="https://github.com/YashKrTripathi/DYPIUOS"
DIR=/opt/actions-runner-os; RUNNER_USER=github-runner; VER=2.338.2
SHA256=baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40   # actions-runner-linux-x64-2.338.2.tar.gz
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)."; exit 1; }
[[ "$(uname -m)" == x86_64 ]] || { echo "This script is for x64 servers."; exit 1; }
id "$RUNNER_USER" >/dev/null 2>&1 || { echo "User $RUNNER_USER missing: run setup-server.sh first."; exit 1; }

apt-get install -y rsync curl >/dev/null

echo "==> Runner files in $DIR"
mkdir -p "$DIR"; chown "$RUNNER_USER":"$RUNNER_USER" "$DIR"
if [[ ! -f "$DIR/config.sh" ]]; then
  sudo -u "$RUNNER_USER" bash -c "cd '$DIR' && curl -fsSL -o r.tgz https://github.com/actions/runner/releases/download/v${VER}/actions-runner-linux-x64-${VER}.tar.gz && echo '$SHA256  r.tgz' | sha256sum -c - && tar xzf r.tgz && rm r.tgz"
  "$DIR/bin/installdependencies.sh" || true
fi
if [[ ! -f "$DIR/.runner" ]]; then
  sudo -u "$RUNNER_USER" bash -c "cd '$DIR' && ./config.sh --unattended --url '$REPO_URL' --token '$TOKEN' --name nexora-os --labels dypiuos --replace"
else
  echo "    runner already configured"
fi
cd "$DIR"; ./svc.sh install "$RUNNER_USER" 2>/dev/null || true; ./svc.sh start

echo "==> Folder the TVs are served from"
mkdir -p /opt/dypiuos; chown -R "$RUNNER_USER":"$RUNNER_USER" /opt/dypiuos; chmod -R a+rX /opt/dypiuos

echo
echo "Done. In GitHub the runner 'nexora-os' should show Idle. Run the 'Deploy' workflow of the DYPIUOS repo (Actions tab), then:"
echo "  curl -I http://127.0.0.1:5000/os/    (200 = live)"
