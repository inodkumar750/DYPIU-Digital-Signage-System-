# SPEC — Media image fitting & campus location master list

## Overview and users
Two CMS fixes requested by the admin (signage operator):
1. **Image auto-fit / manual adjust** — when an admin uploads a poster (e.g. a 9:16
   "Standy Portrait" image) the result must actually fill the target screen. The add-media
   dialog gets an **Auto Fit to Screen** action and **mouse adjustment** (drag to
   reposition, wheel to zoom) on the upload preview.
2. **Campus locations (buildings) stop being hardcoded/derived-only** — a location is
   added **once** and then appears in every building dropdown forever (screen add/edit,
   screen filters, group form, Control Center adopt form, Monitoring filters), even if
   the screens that introduced it are deleted. The `'Building A'` defaults disappear.

Users: CMS admins (Vinod/admin role). TV players are passive consumers — they see the
baked image, unchanged code.

## Feature 1 — Media fit (MediaLibraryPage upload dialog)
Layout: left column preview frame (unchanged sizes: 9:16 → `w-[175px] aspect-[9/16]`,
16:9 → `aspect-video`) becomes an interactive **stage** once an image is chosen; a
control row sits below it.

- **Modes**
  - `Auto Fit to Screen (Fill)` — image covers the whole target frame; parts outside are
    cropped. Default after choosing an image.
  - `Show Whole Image` — whole image visible, blurred darkened copy of the image fills
    the leftover bars (matches the TV's blur-letterbox look).
- **Manual adjust (Fill mode only)**: pointer-drag pans the image, mouse wheel zooms
  100–400%, "Reset position" returns to 100%/centered. Pan is clamped so the frame can
  never show empty space.
- **Baking**: on submit the chosen file is drawn on a canvas at the exact target
  resolution (1920×1080 or 1080×1920) using the same transform shown in the preview
  (WYSIWYG), exported as JPEG q0.92 and uploaded. Because the fit is baked into the
  file, **every player** (browser kiosk, Android TV, webOS) displays it fitting the
  screen — no per-player changes and no server schema change. Videos keep current
  behaviour (no baking; controls hidden).
- Changing Target Screen Ratio resets zoom/pan.

States: empty drop-zone (unchanged), image stage (drag cursor), video preview (unchanged
`<video controls>`), error toasts unchanged.

## Feature 2 — Location master list
- New persisted field `UniversitySettings.campusLocations?: string[]` (JSON blob in
  `university_settings` table — server already accepts arbitrary settings keys, no
  migration).
- `App.tsx` computes `campusBuildings` = sorted union of master list + buildings used by
  live screens/groups (minus `Unassigned building`), and passes `campusBuildings` +
  `onAddBuilding(name)` (+ `onRemoveBuilding(name)` in the manager UI) to Screen
  Management, Screen Groups, Monitoring and Control Center.
- A location is added to the master list **automatically** whenever it is saved from any
  form (new/edited screen, new group, adopted TV) — so "add once, always in dropdown".
- Screen Management gets a **Manage Locations** popover: add a name, remove names not
  used by any screen.
- Hardcode removal: Control Center adopt-form default `|| 'Building A'` → first master
  location or empty with a validation message; placeholder hints `e.g. Building A` →
  neutral wording.

## Edge cases
- Image smaller than target → upscale (TV blur-letterbox hides softness); PNG with
  transparency is baked over the blurred/black backdrop → becomes opaque JPEG (acceptable
  for signage posters).
- Non-image files and videos: fit controls hidden, file uploaded as before.
- Same building typed with different case → single entry (first spelling wins,
  case-insensitive dedupe).
- Deleting the last screen of a building keeps the name in dropdowns (that's the point);
  removing it in Manage Locations is explicit.
- Offline server: settings save fails like every other settings save (toast), list still
  works from derived values for the session.

## Acceptance checklist
- [ ] Upload a 9:16 poster with Target = Standy Portrait → Auto Fit selected by default,
      uploaded file is exactly 1080×1920 and fills the standy with no bars.
- [ ] Drag the preview image, zoom with wheel → uploaded file matches the preview
      position/zoom; Reset restores centered 100%.
- [ ] "Show Whole Image" → uploaded file shows the entire poster over a blurred fill.
- [ ] Video upload flow unchanged.
- [ ] Type a brand-new building when adding a screen (or group / adopting a TV) → it
      appears in every building dropdown and survives reload; deleting the screen does
      not remove it.
- [ ] Manage Locations: can add a name and remove an unused one; in-use names can't be
      removed.
- [ ] No `'Building A'` default anywhere; Control Center adopt requires a building
      instead of silently using Building A.
- [ ] `npm run lint` (tsc --noEmit) passes.
