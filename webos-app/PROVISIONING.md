# DYPIU OS on LG webOS TVs

## How it is built

| Piece | Where it lives | How often it changes |
|---|---|---|
| **Loader app** `in.ac.dypiu.nexora.tv` (`webos-app/app`, ~10 KB) | Installed on each TV | Rarely. It only does what a local app must: system calls, pairing memory, the signage player. |
| **DYPIU OS screen** (home, clock, tiles, boot video, staff menu) | GitHub `YashKrTripathi/DYPIUOS`, copied to `/opt/dypiuos` on the server by a GitHub Actions runner, served at `http://10.100.0.39:5000/os/` | Whenever you like. `git push` and every TV has it within about a minute of its next load. No reinstall. |
| **Signage** (NEXORA) | Server, `/tv` | Already live. |
| **Apps on the home screen, branding, PIN, timers** | CMS, `/api/v1/device/os-config` | Already live. |

The TV runs nothing behind the home screen: signage is unloaded while the home screen is up, and the home screen has no blur, blend or filter effects. That is the lag fix.
If the server cannot be reached the TV shows a small "cannot reach the campus server" screen and retries every 30 s.

## One-time server setup

1. Deploy this repo as usual (it now serves `/os` and has the update endpoint).
2. On the Ubuntu server, once: `sudo bash setup-os-runner.sh <token>` (copy `deploy/setup-os-runner.sh` there with `scp`).
   It installs a second GitHub Actions runner for the private DYPIUOS repo. The repo's `Deploy` workflow copies the files into `/opt/dypiuos` on every push.
3. Run the `Deploy` workflow once in the DYPIUOS repo (Actions tab), then check `curl -I http://10.100.0.39:5000/os/` returns 200.

## Setting up another TV

1. Root it and install Homebrew Channel (the manual part, same as TV 1). In Homebrew Channel turn **SSH Server** on. Note the IP.
2. On a PC on the campus network, in this repo:
   ```
   powershell -ExecutionPolicy Bypass -File webos-app\provision\provision-tv.ps1 -Ip <tv-ip>
   ```
   It copies the SSH key (you type the Homebrew root password once), installs Home Chooser and DYPIU OS with `ares-install`, and opens Home Chooser.
3. On the TV: pick **DYPIU OS** in Home Chooser, then adopt the pairing code in the Control Center.

Needs `npm i -g @webos-tools/cli`, the key pair `dypiu_tv1` / `dypiu_tv1.pub` in `~\.ssh`, and `webos-app/provision/org.webosbrew.homechooser_0.3.0_arm.ipk`.
Put those on the USB stick with this repo so any PC can do a TV. A USB cannot update TVs, it only carries the kit.

## Boot video

Put the file in the DYPIUOS repo as `boot.mp4` (H.264, 1920x1080, 30 fps or less, AAC audio optional, ideally under 20 MB) and push.
It plays on a cold start of the TV (not every time the home screen opens). Any key skips it. If the file is missing or slow to start, a 2.5 s logo splash plays instead.

## Publishing updates

- **Screen change** (look, layout, behaviour, boot video): edit DYPIUOS, `git push`. Done.
- **Loader change** (rare): bump `version` in `webos-app/app/appinfo.json` and `LOADER_VERSION` in `index.html`, run `NEXORA_SERVER=http://10.100.0.39:5000 npm run build:webos`, deploy the server.
  TVs check `/api/v1/device/webos-update` 90 s after boot and every 6 h and try to install the new IPK themselves (3 tries per version). Whether the TV may do that from inside the app is still unproven on this firmware; if it is refused, reinstall with `provision-tv.ps1`.
  Pause with `"enabled": false` in `server/ota-webos.json`.

## Known trade-offs

- While the home screen is up, signage is not running, so an "identify" or urgent message from the Control Center cannot pull the TV back to signage. The TV returns to signage after the idle time (default 2 minutes) anyway.
- The screen files come from the server without a signature. Keep write access to the DYPIUOS repo and `/opt/dypiuos` tight.
- The server address is baked into the loader. Staff can change it in the staff menu, but a TV that cannot reach the baked address cannot show the menu.

## App icons and the app list

An app installed from the developer-mode IPK is not allowed to list the TV's apps or read their icons (the TV denies `listApps`,
`listLaunchPoints` and `file://` reads). So the original icons are collected once from a reference TV and shipped with the OS screen:

```powershell
node webos-app/provision/harvest-icons.cjs 10.40.24.70 ..\DYPIUOS C:\Users\<you>\.ssh\dypiu_tv1
```

This writes `icons/<app id>.png` and `apps.json` into the DYPIUOS repo. Commit and push that repo and every TV shows the real icons
after its next refresh. To add an app, add its id to the `WANTED` list in the script and run it again. If an app is not installed on a
TV, tapping it shows "<app> is not installed on this TV".

## Settings tab

On the TV: Home screen, then Settings (the staff PIN opens it). It checks for and installs updates of the app (the OS screen updates
itself), switches dark/light mode and the dark theme, and turns the UniSync events and the notification tape on or off for that TV only.
