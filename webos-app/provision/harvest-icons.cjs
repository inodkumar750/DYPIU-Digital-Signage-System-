#!/usr/bin/env node
/* Pulls the original app icons off a rooted LG TV and writes them into the DYPIUOS repo, so the OS screen can show them
   as plain files (icons/<app id>.png) without the app having to read the TV's filesystem (it is not allowed to).

   Usage:  node webos-app/provision/harvest-icons.cjs <tv-ip> <path-to-DYPIUOS-checkout> [ssh-private-key]
   Example: node webos-app/provision/harvest-icons.cjs 10.40.24.70 ../DYPIUOS ~/.ssh/dypiu_tv1
   Then commit and push the DYPIUOS repo: the icons reach every TV through the normal deploy.
*/
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const [ip, outDir, keyArg] = process.argv.slice(2);
if (!ip || !outDir) { console.error('Usage: node harvest-icons.cjs <tv-ip> <DYPIUOS-dir> [ssh-key]'); process.exit(1); }
const key = keyArg || path.join(os.homedir(), '.ssh', 'dypiu_tv1');
const ssh = ['-i', key, '-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'LogLevel=ERROR'];

// Apps worth showing, in the order they appear on the All apps tab (title overrides what the TV calls them).
const WANTED = [
  ['youtube.leanback.v4', 'YouTube'], ['netflix', 'Netflix'], ['amazon', 'Prime Video'], ['hotstar', 'JioHotstar'],
  ['com.disney.disneyplus-prod', 'Disney+'], ['youtube.leanback.kids.v4', 'YouTube Kids'],
  ['com.webos.app.browser', 'Web Browser'], ['com.webos.app.discovery', 'LG Store'], ['com.webos.app.mediadiscovery', 'Media Player'],
  ['com.webos.app.lgchannels', 'LG Channels'], ['com.webos.app.livetv', 'Live TV'],
  ['com.webos.app.hdmi1', 'HDMI 1'], ['com.webos.app.hdmi2', 'HDMI 2'], ['com.webos.app.hdmi3', 'HDMI 3'], ['com.webos.app.hdmi4', 'HDMI 4'],
  ['com.webos.app.homeconnect', 'Home Dashboard'], ['com.palm.app.settings', 'TV Settings'],
  ['com.webos.app.miracast', 'Screen Share'], ['airplay', 'AirPlay'], ['com.webos.app.igallery', 'Photo Gallery'],
  ['com.palmdts.devmode', 'Developer Mode'], ['org.webosbrew.hbchannel', 'Homebrew Channel'],
];
const ROOTS = ['/usr/palm/applications', '/mnt/otncabi/usr/palm/applications', '/media/system/apps/usr/palm/applications',
  '/media/cryptofs/apps/usr/palm/applications', '/media/developer/apps/usr/palm/applications'];

const EXPLICIT = {
  'com.webos.app.browser': 'assets/hd1080/webbrowser_extra_large_icon.png',
  'com.webos.app.discovery': 'asset/hd1080/lgstore_130x130.png',
};

const run = (cmd) => { try { return execFileSync('ssh', [...ssh, `root@${ip}`, cmd], { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024 }); } catch { return null; } };

fs.mkdirSync(path.join(outDir, 'icons'), { recursive: true });
const catalog = [];
for (const [id, title] of WANTED) {
  let found = null;
  for (const root of ROOTS) {
    const raw = run(`cat ${root}/${id}/appinfo.json 2>/dev/null`);
    if (!raw || !raw.length) continue;
    let info; try { info = JSON.parse(raw.toString('utf8')); } catch { continue; }
    found = { root, info }; break;
  }
  if (!found) { console.log(`- ${id}: not on this TV`); continue; }
  const { root, info } = found;
  // Some built-in apps use "$name.png" resource placeholders in appinfo.json: those have to be named explicitly.
  const candidates = [EXPLICIT[id], info.largeIcon, info.mediumLargeIcon, info.icon].filter(Boolean);
  let saved = false;
  for (const rel of candidates) {
    if (!/\.png$/i.test(rel)) continue;
    const data = run(`cat '${root}/${id}/${rel.replace(/'/g, '')}' 2>/dev/null`);
    if (data && data.length > 500 && data.length < 250000 && data.slice(1, 4).toString() === 'PNG') {
      fs.writeFileSync(path.join(outDir, 'icons', `${id}.png`), data);
      console.log(`+ ${id}: ${rel} (${data.length} bytes)`);
      saved = true; break;
    }
  }
  if (!saved) { console.log(`- ${id}: no usable PNG icon`); continue; }
  catalog.push({ id, title });
}
fs.writeFileSync(path.join(outDir, 'apps.json'), JSON.stringify(catalog, null, 1) + '\n');
console.log(`\nWrote ${catalog.length} apps to ${path.join(outDir, 'apps.json')}`);
