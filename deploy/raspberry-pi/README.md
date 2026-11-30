# DYPIU OS on a Raspberry Pi (HDMI LED board)

The same DYPIU OS screen as the LG and Google TVs (home, campus events, notification tape, settings) plus NEXORA
signage, on any screen you can reach over HDMI. The Pi runs Chromium full-screen on the campus server's
`/os/pi.html`, so a push to the DYPIUOS repo updates every board — nothing to reinstall on the Pi.

Apps: the board has an **Apps** tab with **YouTube**, **Web Browser** and **Bluetooth** (see "Apps" below). Everything
else is identical to the TVs.

## What you need
- Raspberry Pi 4 or 5 (2 GB RAM is enough; use 4 GB if the board plays a lot of video), a good power supply,
  a microSD card (16 GB+), Ethernet if you can (Wi-Fi works).
- Raspberry Pi OS **Bookworm** (Lite is fine). In Raspberry Pi Imager set a user, Wi-Fi/SSH, and "Enable SSH".
- A screen: the LED board's HDMI input. For boards with an unusual resolution, set it in `/boot/firmware/config.txt`
  (see below).

## Install (about 5 minutes)
1. Boot the Pi, SSH in (or use a keyboard), copy this folder to it:
   ```
   scp -r deploy/raspberry-pi <user>@<pi-address>:~/
   ```
2. Run the setup with your server address (and the screen id + device key if you already created the screen in the CMS):
   ```
   cd ~/raspberry-pi
   sudo bash setup-pi.sh http://10.100.0.39:5000 [SCREEN_ID] [DEVICE_KEY]
   sudo reboot
   ```
3. After the reboot the board shows the DYPIU OS boot screen, then the home screen, then NEXORA signage.
   Without a screen id it shows a **pairing code**: pair it in the CMS under Screens, exactly as for a TV.

Settings live in `/etc/dypiu-kiosk.env` (`sudo systemctl restart dypiu-kiosk` after editing).
Logs: `journalctl -u dypiu-kiosk -f`.

## Using it
- With no keyboard the board just plays signage; the home screen appears at boot and after the idle time set in the CMS.
- To open the staff menu or settings: plug in a keyboard, press any key (home screen opens), then **Y** and the staff PIN
  (the PIN is set in the CMS, Control Center → DYPIU OS on the TVs). **Esc** goes back.
- Notifications pushed from the CMS scroll along the bottom of the board, same as on the TVs.

## Install or update from the SD card (no GitHub, no runner on the Pi)
`dypiu-pi-install.sh` is one self-contained file with everything inside (apps helper, launcher, updater). Build it with
`bash deploy/raspberry-pi/build-installer.sh` whenever this folder changes; the built file is committed.
1. Copy `dypiu-pi-install.sh` to the SD card's boot drive (Windows shows it as **bootfs**).
2. Put the card in the Pi, open a terminal (keyboard: `Ctrl+Alt+F2`) and run
   `sudo bash /boot/firmware/dypiu-pi-install.sh` (older Raspberry Pi OS: `/boot/dypiu-pi-install.sh`).
It keeps the paired screen and settings; the screen restarts when it is done. After this one install, DYPIU OS > Settings >
Check for updates fetches later versions from the campus server (`/pi/`), so the card is not needed again.

## Apps (YouTube, Web Browser, Bluetooth)
The Apps tab lists what is installed on the board: YouTube and the browser use Chromium, Bluetooth uses `blueman-manager`
(`setup-pi.sh` installs it with `bluez` and Bluetooth audio). A small helper (`/usr/local/bin/dypiu-helper`, started by the
kiosk) opens them; it only listens on the Pi itself, only accepts requests from the campus server's page, and can only start
these three apps.
- Open: keyboard or mouse -> home screen -> Apps. Use the keyboard/mouse inside the app (arrow keys + Enter on the home screen).
- **Close an app:** `Ctrl+W` in YouTube / the browser, or close the window in Bluetooth; DYPIU OS is underneath.
  Every app also closes by itself after `APP_TIMEOUT_MIN` minutes (default 20, in `/etc/dypiu-kiosk.env`).
- **Settings tab (staff PIN):** **Sound output** (HDMI, headphone jack or a paired Bluetooth speaker), **Volume** (left/right,
  OK mutes), **Wi-Fi** (OK opens the Wi-Fi manager, left/right switches Wi-Fi off/on, off only when a network cable is
  connected so the board never cuts itself off) and **Bluetooth** (OK opens the manager, left/right switches it).
- **Dark mode:** YouTube, the browser and the Bluetooth / Wi-Fi windows open dark. `DARK_MODE=0` in `/etc/dypiu-kiosk.env`
  turns it off.
- Bluetooth: pair a speaker, headphones, keyboard or remote there. The board needs a Bluetooth adapter (Pi 3/4/5 have one).
- An app that is not installed is simply not listed. If the Apps tab is missing, check `journalctl -u dypiu-kiosk -f` and that
  `/usr/local/bin/dypiu-helper` exists (re-run `setup-pi.sh`).
- The browser and YouTube are for staff use: nothing blocks other sites. Keep the board physically supervised or leave the
  Apps tab to boards that need it.

## Display tuning (LED boards)
Edit `/boot/firmware/config.txt`, then reboot:
```
hdmi_force_hotplug=1          # show an image even if the board is powered on after the Pi
hdmi_group=2
hdmi_mode=82                  # 1920x1080 60 Hz; other modes: `tvservice -m DMT` / `-m CEA`
disable_overscan=1
```
For a board with a custom size, set the mode your controller card expects, then add
`EXTRA_FLAGS=--force-device-scale-factor=1.25` in `/etc/dypiu-kiosk.env` if text is too small on a very large panel.
The Pi restarts itself every night at 04:00 (`/etc/cron.d/dypiu-nightly-reboot`); delete that file to turn it off.

## Notes
- The first-time setup was written from the Raspberry Pi OS Bookworm documentation; try it on one board first
  and keep a keyboard handy.
- To move a board to another server: staff menu → Change server address, or edit `/etc/dypiu-kiosk.env`.
- To re-pair: staff menu → Re-pair this TV.
