# CampusCast Android TV Player (`CampusCastTV`)

Dedicated standalone Android TV kiosk `.apk` project for **D.Y. Patil International University**.

## Features
- **True Standalone Digital Signage:** Runs directly on the Sansui / Android TV with zero casting or laptop mirroring needed.
- **TV Remote Friendly Setup:** First launch asks for the Server URL (e.g. `http://10.100.0.39:5000`), the Screen ID and (optionally) the device key shown in the CMS. Nothing is hard-coded.
- **24/7 Immersive Kiosk & Wake Lock:** Keeps TV screen on, hides navigation bars, allows HTTP LAN playback (`usesCleartextTraffic=true`), auto-plays videos, and retries automatically every 5s if Wi-Fi drops.
- **Auto-Start on Boot:** Automatically opens CampusCast TV when the TV powers on.
- **Hidden Admin Menu:** Press `MENU` (or press `BACK` 3 times quickly) on the TV remote to change Screen ID or Server IP.

## Build `.apk`
Open the `android-tv-app` folder in **Android Studio** -> **Build > Build Bundle(s) / APK(s) > Build APK(s)**, or compile via Gradle: `./gradlew assembleRelease` (set `NEXORA_KEYSTORE`, `NEXORA_KEYSTORE_PASSWORD`, `NEXORA_KEY_ALIAS`, `NEXORA_KEY_PASSWORD` for the release key; without them the debug key is used). Output: `app/build/outputs/apk/release/NEXORA-TV.apk`.

## DYPIU OS home screen (v1.1.0+)

The app now hosts the same DYPIU OS screen as the LG TVs (home, events, notification tape, settings, update check)
and NEXORA signage. It is on by default; untick "DYPIU OS home screen" on the setup screen (MENU, or BACK x3) for the
old signage-only behaviour.

- `assets/loader.html` is the Android twin of the webOS loader: it loads `<server>/os/?platform=android` and the
  signage player, switches between them and remembers pairing.
- `OsBridge.kt` gives the OS screen the real installed apps (leanback launchers first), their real icons
  (the OS asks for `/os/icons/<package>.png`, answered from the device), app launching, and the app update flow
  (`/api/v1/device/app-version`, SHA-256 checked). Only the local loader page holds the bridge token, so pages from
  the signage player cannot call it.
- The OS screen itself is served by the campus server (DYPIUOS repo), so UI changes reach the Google TVs without a new APK.
- Home row apps are set per platform in the CMS config (`apps.android`, package names); only installed ones show.
- Remote keys: D-pad + OK navigate, BACK closes menus / leaves signage, YELLOW (or Y on a keyboard) opens the staff PIN,
  MENU or BACK x3 opens the setup screen.

### Starting at power-on, and the HOME key (Google TV)
The app starts by itself at power-on / wake (auto-launch + overlay permission; checked on a Google TV R4G, Android 14):
DYPIU OS home screen, then NEXORA signage after the boot countdown.

Google TV does not let an app own the HOME key: Google's launcher (`com.google.android.apps.tv.launcherx`) outranks any
app, `cmd package set-home-activity` is accepted but ignored, and disabling that launcher makes HOME fall through to the
setup wizard's recovery screen (disabling that component needs root). So since 1.1.2 the app watches which app comes to the
front (usage access) and, when a home screen appears, brings DYPIU OS straight back (about one second). HOME inside YouTube
etc. therefore ends on DYPIU OS. This needs "usage access", granted once per TV over adb:
`adb shell appops set in.ac.dypiu.campuscast.tv GET_USAGE_STATS allow` (it survives reboots and app updates).
Do not disable launcherx (re-enable with `adb shell pm enable com.google.android.apps.tv.launcherx`).
Staff can still reach Android settings from the OS staff menu (Y / yellow, PIN, "Open Android settings").

Installing over adb on a developer-mode TV:
`adb connect <ip>:5555`, `adb install -r NEXORA-TV.apk`, then
`adb shell appops set in.ac.dypiu.campuscast.tv SYSTEM_ALERT_WINDOW allow`,
`adb shell appops set in.ac.dypiu.campuscast.tv GET_USAGE_STATS allow`,
`adb shell am start -n in.ac.dypiu.campuscast.tv/.MainActivity`, then enter the server address on the setup screen
(leave Screen ID empty to get a pairing code and adopt the TV in the CMS). Updating from Settings needs
"Install unknown apps" allowed for DYPIU OS once.
