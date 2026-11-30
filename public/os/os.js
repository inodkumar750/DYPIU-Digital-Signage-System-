/* DYPIU OS screen. Runs inside the thin loader app on the TV (talks to it with postMessage) and is
   served by the campus server, so a `git push` here changes every TV without reinstalling anything.
   ES5 only: older webOS browsers are in the fleet. */
(function () {
  var OS_UI_VERSION = '3.8';
  var LS = window.localStorage;
  function $(id) { return document.getElementById(id); }
  function lsGet(k, fb) { try { var v = LS.getItem(k); return v === null ? fb : v; } catch (e) { return fb; } }
  function lsSet(k, v) { try { LS.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  var params = (function () { var o = {}; location.search.replace(/^\?/, '').split('&').forEach(function (p) { var kv = p.split('='); if (kv[0]) o[kv[0]] = decodeURIComponent(kv[1] || ''); }); return o; })();

  var DARKS = [['navy', 'Midnight navy'], ['gold', 'Charcoal and gold'], ['green', 'Deep green']];
  var DEFAULT_CFG = {
    brand: { name: 'DYPIU OS', tagline: 'D. Y. Patil International University' },
    bootSeconds: 10, idleSeconds: 120, theme: 'navy',
    apps: [
      { id: 'youtube.leanback.v4', label: 'YouTube', icon: 'play' },
      { id: 'com.webos.app.browser', label: 'Web Browser', icon: 'globe' },
      { id: 'com.webos.app.hdmi1', label: 'HDMI 1', icon: 'hdmi' },
      { id: 'com.webos.app.hdmi2', label: 'HDMI 2', icon: 'hdmi' },
      { id: 'com.webos.app.livetv', label: 'Live TV', icon: 'tv' },
      { id: 'com.palm.app.settings', label: 'TV Settings', icon: 'gear' }
    ]
  };
  // Android / Google TV: the loader passes ?platform=android. The app list comes from the device itself
  // (real installed apps, real icons) instead of apps.json, and the home row is the pinned apps that are installed.
  var isAndroid = params.platform === 'android';
  // Raspberry Pi / PC board (pi.html): the loader sends the apps its helper can start (YouTube, browser, Bluetooth) in an
  // 'apps' event, like Android; with none (helper not installed) the app rows stay hidden
  var isPi = params.platform === 'pi';
  if (isAndroid || isPi) DEFAULT_CFG.apps = [];
  var cfg = DEFAULT_CFG;
  try { var cached = JSON.parse(lsGet('dypiuos_cfg', 'null')); if (cached && cached.apps) cfg = cached; } catch (e) {}

  var ICONS = {
    play: '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    hdmi: '<path d="M4 8h16v6l-3 4H7l-3-4z"/><path d="M8 11h8"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
    cast: '<path d="M4 18a3 3 0 013 3M4 14a7 7 0 017 7M4 10a11 11 0 0111 11"/><path d="M4 6h16v13h-5"/>',
    bluetooth: '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>',
    wifi: '<path d="M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0"/><circle cx="12" cy="19" r="1"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
    film: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M8 6l-2 4M13 6l-2 4M18 6l-2 4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    app: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'
  };

  // ── Per-TV preferences (Settings tab) ──
  var prefs = (function () {
    var p = {}; try { p = JSON.parse(lsGet('dypiuos_prefs', 'null')) || {}; } catch (e) { p = {}; }
    var old = lsGet('dypiuos_theme', '');                       // from OS screen 3.0/3.1
    if (!p.mode && old) p.mode = old === 'light' ? 'light' : 'dark';
    if (!p.dark && old && old !== 'light') p.dark = old;
    if (p.events === undefined) p.events = true;
    if (p.notices === undefined) p.notices = true;
    return p;
  })();
  function savePrefs() { lsSet('dypiuos_prefs', JSON.stringify(prefs)); }
  function darkKey() { var t = prefs.dark || cfg.theme; for (var i = 0; i < DARKS.length; i++) if (DARKS[i][0] === t) return t; return 'navy'; }
  function modeKey() { return prefs.mode || (cfg.theme === 'light' ? 'light' : 'dark'); }
  function themeKey() { if (isPi) return 'black'; return modeKey() === 'light' ? 'light' : darkKey(); }
  function themeName() { var k = darkKey(); for (var i = 0; i < DARKS.length; i++) if (DARKS[i][0] === k) return DARKS[i][1]; return k; }
  function applyTheme() { document.body.className = document.body.className.replace(/\btheme-\w+/, '').replace(/\s+/g, ' ') + ' theme-' + themeKey(); }
  function cycleDark(dir) {
    var cur = darkKey(), i = 0; for (; i < DARKS.length; i++) if (DARKS[i][0] === cur) break;
    prefs.dark = DARKS[(i + (dir || 1) + DARKS.length) % DARKS.length][0]; savePrefs(); applyTheme();
  }

  // ── Loader bridge (the loader owns Luna, the signage player, pairing and self-update) ──
  var loaderState = {}, upd = { state: '' }, launchTitle = {};
  function toLoader(cmd, extra) {
    var m = { type: 'dypiu-os', cmd: cmd };
    if (extra) for (var k in extra) m[k] = extra[k];
    try { window.parent.postMessage(m, '*'); } catch (e) {}
  }
  function launchApp(id, title) { launchTitle[id] = title || id; toLoader('launch', { id: id }); }
  function showSignage() { stopBoot(); clearTimeout(idleTimer); toLoader('signage'); }
  var toastTimer = null;
  function toast(t) { var el = $('toast'); el.textContent = t; el.className = 'show'; clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.className = ''; }, 4000); }

  // ── State ──
  var visible = true, overlayMode = '', pinTarget = '';
  var tab = 'home', zone = 'hero', idx = 0;
  var tabEls = [], heroEls = [], appEls = [], campusEls = [], gridEls = [], egridEls = [], settingEls = [];
  var booting = false, bootLeft = 0, bootTimer = null, idleTimer = null;

  // ── Apps: the catalog (apps.json) and the original icons (icons/<id>.png) were harvested from a real TV ──
  var catalog = [], hasIcon = {}, appSig = '';
  function fillIcon(card, id, glyph, title) {
    card.innerHTML = '';
    var fallback = function () {
      card.innerHTML = '';
      if (glyph && ICONS[glyph]) { card.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[glyph] + '</svg>'; return; }
      var l = document.createElement('div'); l.className = 'letter'; l.textContent = String(title || '?').charAt(0).toUpperCase(); card.appendChild(l);
    };
    if (!hasIcon[id]) { fallback(); return; }
    var im = document.createElement('img'); im.className = 'ic'; im.onerror = fallback;
    im.src = 'icons/' + encodeURIComponent(id) + '.png'; card.appendChild(im);
  }
  function makeAppItem(id, title, glyph) {
    var it = document.createElement('div'); it.className = 'item';
    var card = document.createElement('div'); card.className = 'card';
    var nm = document.createElement('div'); nm.className = 'name'; nm.textContent = title;
    it.appendChild(card); it.appendChild(nm);
    fillIcon(card, id, glyph, title);
    it.onclick = function () { launchApp(id, title); };
    return it;
  }
  function loadCatalog() {
    if (isAndroid || isPi) return;               // the Android / Pi loader sends the apps ('apps' event)
    var x = new XMLHttpRequest();
    x.open('GET', 'apps.json', true); x.timeout = 8000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || x.status !== 200) return;
      try {
        var list = JSON.parse(x.responseText); if (!(list instanceof Array)) return;
        catalog = list; hasIcon = {}; list.forEach(function (a) { hasIcon[a.id] = 1; });
        renderApps();
      } catch (e) {}
    };
    x.send();
  }

  // ── Render ──
  var brandTimer = null, brandLast = 0, brandEnded = 0;
  function renderBrand() { if (!brandTimer) $('brandName').textContent = cfg.brand.name; }
  // The name types itself out: the full university name, then it is replaced by DYPIU OS
  function typeBrand() {
    clearTimeout(brandTimer);
    var full = 'D Y PATIL INTERNATIONAL UNIVERSITY', short = cfg.brand.name || 'DYPIU OS';
    var el = $('brandName'), i = 0, phase = 0;
    el.className = 'typing'; el.textContent = ''; brandLast = new Date().getTime();
    (function step() {
      brandLast = new Date().getTime();
      if (phase === 0) {
        i++; el.textContent = full.substring(0, i);
        if (i >= full.length) { phase = 1; brandTimer = setTimeout(step, 1500); return; }
        brandTimer = setTimeout(step, 60);
      } else if (phase === 1) {
        i--; el.textContent = full.substring(0, Math.max(0, i));
        if (i <= 0) { phase = 2; i = 0; brandTimer = setTimeout(step, 300); return; }
        brandTimer = setTimeout(step, 24);
      } else {
        i++; el.textContent = short.substring(0, i);
        if (i >= short.length) { el.className = ''; brandTimer = null; brandEnded = new Date().getTime(); return; }
        brandTimer = setTimeout(step, 110);
      }
    })();
  }
  function rowInner(rowId) { var r = $(rowId); r.innerHTML = '<div class="inner"></div>'; return r.firstChild; }
  function homeApps() {
    if (!isAndroid && !isPi) return cfg.apps;
    var have = {}, list;
    catalog.forEach(function (a) { have[a.id] = 1; });
    list = cfg.apps.filter(function (a) { return have[a.id]; });
    if (!list.length) list = catalog.slice(0, 8).map(function (a) { return { id: a.id, label: a.title, icon: a.glyph || '' }; });
    return list;
  }
  function renderApps() {
    if (isPi && !catalog.length) {               // no apps on this board (the helper is not installed): hide the app rows
      rowInner('rowApps'); appEls = []; gridEls = [];
      $('rowApps').style.display = 'none'; $('btnApps').style.display = 'none';
      var lbl = document.querySelector('#tabHome .rowlabel'); if (lbl) lbl.style.display = 'none';
      return;
    }
    if (isPi) {
      $('rowApps').style.display = ''; $('btnApps').style.display = '';
      var lbl2 = document.querySelector('#tabHome .rowlabel'); if (lbl2) lbl2.style.display = '';
    }
    var inner = rowInner('rowApps'); appEls = [];
    var pinned = homeApps();
    pinned.forEach(function (a) { var it = makeAppItem(a.id, a.label, a.icon); inner.appendChild(it); appEls.push(it); });
    var all = document.createElement('div'); all.className = 'item';
    all.innerHTML = '<div class="card"><svg viewBox="0 0 24 24">' + ICONS.app + '</svg></div><div class="name">All apps</div>';
    all.onclick = function () { setTab('apps'); setFocus('grid', 0); };
    inner.appendChild(all); appEls.push(all);
    // grid: pinned apps first, then the rest of the catalog
    var g = $('grid'); g.innerHTML = ''; gridEls = [];
    var seen = {}, list = [];
    pinned.forEach(function (a) { seen[a.id] = 1; list.push({ id: a.id, title: a.label, glyph: a.icon }); });
    catalog.forEach(function (a) { if (!seen[a.id]) { seen[a.id] = 1; list.push({ id: a.id, title: a.title, glyph: a.glyph || '' }); } });
    list.forEach(function (a) { var it = makeAppItem(a.id, a.title, a.glyph); g.appendChild(it); gridEls.push(it); });
    hookMouse();
    refocus();
  }

  // ── Campus events from UniSync (live, upcoming, past) ──
  var events = [], eventsOk = true, eventSig = '';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function validDate(iso) { if (!iso) return null; var d = new Date(iso); return isNaN(d.getTime()) ? null : d; }
  function fmtTime(d) { var h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM'; h = h % 12; if (!h) h = 12; return h + ':' + pad2(d.getMinutes()) + ' ' + ap; }
  function fmtDay(d, year) { return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + (year ? ' ' + d.getFullYear() : ''); }
  function evWhen(e) {
    var s = validDate(e.startDate), en = validDate(e.endDate);
    if (e.state === 'live') return 'Live now' + (en ? ' · until ' + fmtTime(en) : '');
    if (!s) return '';
    if (e.state === 'past') return fmtDay(s, true);
    return fmtDay(s, false) + ' · ' + fmtTime(s);
  }
  function evBadge(e) {
    if (e.state === 'live') return ['LIVE', 'live'];
    if (e.state === 'past') return ['PAST', 'past'];
    var s = validDate(e.startDate); return [s ? s.getDate() + ' ' + MONTHS[s.getMonth()].toUpperCase() : 'SOON', 'up'];
  }
  function loadImg(el) {   // pictures are loaded when a card is near the focus, so a long past-events list stays light
    var u = el.getAttribute('data-img');
    if (u && el.firstChild) { el.setAttribute('data-img', ''); el.firstChild.style.backgroundImage = 'url("' + u.replace(/"/g, '%22') + '")'; }
  }
  function makeEventItem(e, big) {
    var it = document.createElement('div'); it.className = 'item photo ev' + (big ? ' big' : '');
    var card = document.createElement('div'); card.className = 'card';
    if (e.imageUrl) it.setAttribute('data-img', e.imageUrl);
    else card.innerHTML = '<svg class="eicon" viewBox="0 0 24 24">' + ICONS.cal + '</svg>';
    var b = evBadge(e), badge = document.createElement('div'); badge.className = 'badge ' + b[1]; badge.textContent = b[0];
    var cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = e.title;
    card.appendChild(badge); card.appendChild(cap);
    var nm = document.createElement('div'); nm.className = 'name'; nm.textContent = evWhen(e);
    it.appendChild(card); it.appendChild(nm);
    it.onclick = function () { openEvent(e); };
    return it;
  }
  function renderEvents() {
    var list = prefs.events ? events : [];
    // Home row: live first, then upcoming, then the latest past events
    var inner = rowInner('rowCampus'); campusEls = [];
    list.slice(0, 16).forEach(function (e, i) {
      var it = makeEventItem(e, false); inner.appendChild(it); campusEls.push(it); if (i < 8) loadImg(it);
    });
    if (list.length) {
      var all = document.createElement('div'); all.className = 'item';
      all.innerHTML = '<div class="card"><svg viewBox="0 0 24 24">' + ICONS.cal + '</svg></div><div class="name">All events</div>';
      all.onclick = function () { setTab('events'); setFocus('egrid', 0); };
      inner.appendChild(all); campusEls.push(all);
    }
    $('campusLabel').style.display = campusEls.length ? '' : 'none';
    // Events tab: three sections
    var g = $('egrid'); g.innerHTML = ''; egridEls = []; eScroll = 0; g.style.transform = '';
    var groups = [['live', 'Live now'], ['upcoming', 'Coming up'], ['past', 'Past events']], any = false;
    groups.forEach(function (gr) {
      var items = list.filter(function (e) { return e.state === gr[0]; });
      if (!items.length) return;
      any = true;
      var h = document.createElement('div'); h.className = 'ehead'; h.innerHTML = esc(gr[1]) + '<span>' + items.length + '</span>'; g.appendChild(h);
      items.forEach(function (e, i) { var it = makeEventItem(e, true); g.appendChild(it); egridEls.push(it); if (i < 8) loadImg(it); });
    });
    if (!any) { var m = document.createElement('div'); m.className = 'eempty'; m.textContent = eventsOk ? 'No campus events to show right now.' : 'Events are not available right now.'; g.appendChild(m); }
    hookMouse();
  }
  function loadEvents() {
    if (!prefs.events) return;
    var x = new XMLHttpRequest();
    x.open('GET', '/api/v1/device/os-events', true); x.timeout = 12000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || x.status !== 200) return;
      try {
        var j = JSON.parse(x.responseText), list = j.events || [];
        var sig = JSON.stringify(list) + (j.ok ? '1' : '0');
        if (sig === eventSig) return;
        eventSig = sig; events = list; eventsOk = j.ok !== false;
        renderEvents(); refocus();
      } catch (e) {}
    };
    x.send();
  }
  var eScroll = 0;
  function scrollEgrid(el) {    // keep the focused card (and its section heading) on screen
    var H = window.innerHeight - 96 - (/has-tape/.test(document.body.className) ? 64 : 0);
    var top = el.offsetTop, bot = top + el.offsetHeight + 40;
    if (top - 70 < eScroll) eScroll = Math.max(0, top - 70);
    else if (bot - eScroll > H) eScroll = bot - H;
    $('egrid').style.transform = 'translate3d(0,' + (-eScroll) + 'px,0)';
  }
  function openEvent(e) {
    clearTimeout(idleTimer); stopBoot(); overlayMode = 'event';
    var h = '';
    if (e.imageUrl) h += '<div class="evimg" id="evimg"></div>';
    h += '<h2>' + esc(e.title) + '</h2><div class="sub">' + esc(evWhen(e)) + '</div>';
    if (e.venue) h += '<div class="evline"><b>Venue</b>' + esc(e.venue) + '</div>';
    if (e.organizerName) h += '<div class="evline"><b>By</b>' + esc(e.organizerName) + '</div>';
    if (e.category) h += '<div class="evline"><b>Type</b>' + esc(e.category) + '</div>';
    h += '<div class="sbtn focus" id="evClose">Close</div>';
    $('card').innerHTML = h;
    if (e.imageUrl) $('evimg').style.backgroundImage = 'url("' + String(e.imageUrl).replace(/"/g, '%22') + '")';
    $('evClose').onclick = closeOverlay;
    $('overlay').className = 'show';
  }

  // ── Notification tape (pushed from the NEXORA admin panel) ──
  var notices = [], noticeSig = '';
  function renderTape() {
    var track = $('tapeTrack'), body = document.body, list = prefs.notices ? notices : [];
    track.style.animation = 'none'; track.innerHTML = '';
    if (!list.length) { body.className = body.className.replace(/\s*has-tape/g, ''); return; }
    if (!/has-tape/.test(body.className)) body.className += ' has-tape';
    var unit = document.createElement('span'); unit.className = 'unit';
    list.forEach(function (n) {
      var s = document.createElement('span'); s.className = 'note ' + (n.level || 'info');
      if (n.level === 'urgent' || n.level === 'important') { var t = document.createElement('span'); t.className = 'ntag'; t.textContent = n.level === 'urgent' ? 'URGENT' : 'IMPORTANT'; s.appendChild(t); }
      var x = document.createElement('span'); x.className = 'ntxt'; x.textContent = n.text; s.appendChild(x);
      unit.appendChild(s);
    });
    track.appendChild(unit);
    var w = unit.offsetWidth || 1, copies = Math.max(1, Math.ceil(window.innerWidth / w));
    var half = document.createElement('span'); half.className = 'half';
    for (var i = 0; i < copies; i++) half.appendChild(unit.cloneNode(true));
    track.innerHTML = ''; track.appendChild(half); track.appendChild(half.cloneNode(true));
    var dur = Math.max(14, Math.round(w * copies / 110));      // about 110 px per second
    track.style.animation = 'tape ' + dur + 's linear infinite';
    refocus();
  }
  function loadNotices() {
    if (!prefs.notices) return;
    var x = new XMLHttpRequest();
    x.open('GET', '/api/v1/device/os-notifications?t=' + new Date().getTime(), true); x.timeout = 8000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || x.status !== 200) return;
      try {
        var items = JSON.parse(x.responseText).items || [], sig = JSON.stringify(items);
        if (sig === noticeSig) return;
        noticeSig = sig; notices = items; renderTape();
      } catch (e) {}
    };
    x.send();
  }

  // ── Settings tab (opens after the staff PIN) ──
  var updTimer = null;
  function updLines() {
    var cur = String(upd.current || loaderState.loaderVersion || '?').replace(/\.0$/, '');
    var s = upd.state;
    if (s === 'checking') return 'Checking…';
    if (s === 'uptodate') return 'App ' + cur + ' is up to date · screen ' + OS_UI_VERSION + ' is up to date';
    if (s === 'available') return 'App update ' + upd.version + ' is available (installed now: ' + cur + ')';
    if (s === 'installing') return 'Installing app ' + (upd.version || '') + ' — the TV restarts the app when it is done';
    if (s === 'installed') return 'Installed — restarting…';
    if (s === 'error') return 'Could not update: ' + (upd.text || 'unknown problem');
    if (s === 'noanswer') return 'The app on this TV is too old to check from here. Reinstall DYPIU OS once (see the provisioning guide).';
    return 'App ' + cur + ' · screen ' + OS_UI_VERSION + ' · the screen updates itself, the app updates when asked';
  }
  function settingRows() {
    var avail = upd.state === 'available';
    var rows = [
      { title: avail ? 'Install update ' + upd.version : 'Check for updates', sub: updLines(), value: avail ? 'Install' : (upd.state === 'checking' || upd.state === 'installing' ? '…' : 'Check'), act: function () { doUpdate(); } },
      { title: 'Colour mode', sub: 'Dark is easier on the eyes at night; light suits bright rooms', value: modeKey() === 'light' ? 'Light' : 'Dark', act: function () { prefs.mode = modeKey() === 'light' ? 'dark' : 'light'; savePrefs(); applyTheme(); drawSettings(); }, adj: function () { prefs.mode = modeKey() === 'light' ? 'dark' : 'light'; savePrefs(); applyTheme(); drawSettings(); } },
      { title: 'Colour theme', sub: 'Used in dark mode', value: themeName(), act: function () { cycleDark(1); drawSettings(); }, adj: function (d) { cycleDark(d); drawSettings(); } },
      { title: 'Campus events from UniSync', sub: 'Live, upcoming and past events on the home screen and the Events tab', value: prefs.events ? 'On' : 'Off', sw: prefs.events, act: function () { toggleEvents(); }, adj: function () { toggleEvents(); } },
      { title: 'Notification tape', sub: 'Campus notices that scroll along the bottom of the screen', value: prefs.notices ? 'On' : 'Off', sw: prefs.notices, act: function () { toggleNotices(); }, adj: function () { toggleNotices(); } },
      { title: 'Staff tools', sub: isAndroid ? 'Re-pair, change server, restart, open Android settings' : 'Re-pair this TV, change the server address, restart', value: 'Open', act: function () { openStaff(); } }
    ];
    if (isPi) rows = rows.filter(function (r) { return r.title !== 'Colour mode' && r.title !== 'Colour theme'; });
    return isPi ? piSettingRows(rows) : rows;
  }
  // ── Raspberry Pi board controls (sound output, volume, Wi-Fi, Bluetooth): the board helper answers via the loader ──
  var sysInfo = null, sysAt = 0, sysAsked = false;
  function loadSys() {
    sysAt = new Date().getTime(); toLoader('sys', { op: 'get' });
    if (!sysAsked) setTimeout(function () { if (!sysInfo) { sysAsked = true; if (tab === 'settings') drawSettings(); } }, 4000);
  }
  function sysOp(op, arg) { toLoader('sys', { op: op, arg: arg }); }
  function sinkName(s) {
    var d = String(s.desc || s.name || '');
    if (/hdmi/i.test(d)) return 'HDMI';
    if (/bluez|bluetooth/i.test(String(s.name) + d)) return d.replace(/\s*[-–(]\s*(A2DP|HSP|HFP).*$/i, '') || 'Bluetooth';
    if (/analog|headphone|stereo/i.test(d)) return 'Headphone jack';
    return d || 'Output';
  }
  function piSettingRows(rows) {
    var info = sysInfo, extra = [];
    if (!info) {
      extra.push({ title: 'Board controls', sub: sysAsked ? 'The board helper did not answer. Run the DYPIU OS installer on this board once.' : 'Loading…', value: '…', act: function () { loadSys(); } });
    } else {
      var a = info.audio, w = info.wifi, b = info.bluetooth;
      if (a) {
        var cur = null; a.sinks.forEach(function (s) { if (s.default) cur = s; });
        extra.push({ title: 'Sound output', sub: 'HDMI to the screen, the headphone jack or a paired Bluetooth speaker. OK or left / right switches', value: cur ? sinkName(cur) : '—', act: function () { sysOp('audio-next'); }, adj: function () { sysOp('audio-next'); } });
        extra.push({ title: 'Volume', sub: 'Left / right changes the level, OK mutes', value: a.mute ? 'Muted' : (a.volume === null ? '—' : a.volume + '%'), act: function () { sysOp('mute'); }, adj: function (d) { sysOp('volume', d > 0 ? 5 : -5); } });
      }
      if (w) extra.push({ title: 'Wi-Fi', sub: (w.ssid ? 'Connected to ' + w.ssid : (w.on ? 'Not connected' : 'Wi-Fi is off')) + (info.ip ? ' · board address ' + info.ip : '') + ' · OK opens the Wi-Fi manager, left / right switches Wi-Fi on or off (off only when a network cable is connected)', value: w.on ? (w.ssid || 'On') : 'Off', act: function () { launchApp('wifi', 'Wi-Fi'); }, adj: function () { sysOp('wifi-toggle'); } });
      if (b) extra.push({ title: 'Bluetooth', sub: (b.devices.length ? 'Connected: ' + b.devices.join(', ') : (b.on ? 'No device connected' : 'Bluetooth is off')) + ' · OK opens the Bluetooth manager, left / right switches it on or off', value: b.on ? 'On' : 'Off', act: function () { launchApp('bluetooth', 'Bluetooth'); }, adj: function () { sysOp('bt-toggle'); } });
    }
    rows.splice.apply(rows, [1, 0].concat(extra));
    return rows;
  }
  function toggleEvents() { prefs.events = !prefs.events; savePrefs(); applyPrefs(); if (prefs.events) { eventSig = ''; loadEvents(); } drawSettings(); }
  function toggleNotices() { prefs.notices = !prefs.notices; savePrefs(); applyPrefs(); if (prefs.notices) { noticeSig = ''; loadNotices(); } drawSettings(); }
  var settingRowsNow = [];
  function drawSettings() {
    var box = $('settings'), keep = zone === 'settings' ? idx : 0;
    if (isPi && new Date().getTime() - sysAt > 4000) loadSys();
    settingRowsNow = settingRows(); box.innerHTML = ''; settingEls = [];
    settingRowsNow.forEach(function (r) {
      var el = document.createElement('div'); el.className = 'srow';
      el.innerHTML = '<div class="sl"><div class="st">' + esc(r.title) + '</div><div class="ss">' + esc(r.sub) + '</div></div><div class="sv' + (r.sw === true ? ' sw on' : r.sw === false ? ' sw off' : '') + '">' + esc(r.value) + '</div>';
      el.onclick = function () { r.act(); };
      settingEls.push(el);
      box.appendChild(el);
    });
    var ab = document.createElement('div'); ab.className = 'about';
    ab.innerHTML = 'Server: ' + esc(loaderState.server || location.origin) + ' · Screen: ' + esc(loaderState.screen || loaderState.screenName || 'not paired yet') +
      '<br>Update log: ' + esc(upd.log || loaderState.updateLog || 'none yet');
    box.appendChild(ab);
    hookMouse();
    if (zone === 'settings') setFocus('settings', keep);
  }
  function doUpdate() {
    if (upd.state === 'checking' || upd.state === 'installing') return;
    if (upd.state === 'available') { toLoader('installUpdate'); upd.state = 'installing'; drawSettings(); }
    else {
      upd = { state: 'checking', current: upd.current }; drawSettings();
      toLoader('checkUpdate'); checkFiles(true);
      clearTimeout(updTimer); updTimer = setTimeout(function () { if (upd.state === 'checking') { upd.state = 'noanswer'; drawSettings(); } }, 9000);
    }
  }
  function applyPrefs() {                      // after a Settings switch
    var evTab = null; tabEls.forEach(function (el) { if (el.getAttribute('data-tab') === 'events') evTab = el; });
    if (evTab) evTab.style.display = prefs.events ? '' : 'none';
    renderEvents(); renderTape(); hookMouse();
  }
  function selectTab(name) {
    if (name === 'settings') { openPin('settings'); return; }
    setTab(name); setFocus('tabs', tabNames().indexOf(name));
  }

  function hookMouse() {
    [['tabs', liveTabs()], ['hero', heroEls], ['apps', appEls], ['campus', campusEls], ['egrid', egridEls], ['settings', settingEls], ['grid', gridEls]].forEach(function (z) {
      z[1].forEach(function (el, i) { el.onmouseenter = function () { if (!overlayMode && !booting) setFocus(z[0], i); }; });
    });
  }

  // ── Focus model: zones are tabs / hero / apps / campus (Home tab), tabs / egrid (Events), tabs / grid (Apps), tabs / settings ──
  var COLS = 6, ECOLS = 4;
  function liveTabs() { return tabEls.filter(function (el) { var t = el.getAttribute('data-tab'); return !(t === 'events' && !prefs.events) && !(t === 'apps' && isPi && !catalog.length); }); }
  function tabNames() { return liveTabs().map(function (el) { return el.getAttribute('data-tab'); }); }
  function zoneEls(z) { return z === 'tabs' ? liveTabs() : z === 'hero' ? heroEls : z === 'apps' ? appEls : z === 'campus' ? campusEls : z === 'egrid' ? egridEls : z === 'settings' ? settingEls : gridEls; }
  function zoneOrder() { return tab === 'home' ? ['tabs', 'hero', 'apps', 'campus'] : tab === 'events' ? ['tabs', 'egrid'] : tab === 'settings' ? ['tabs', 'settings'] : ['tabs', 'grid']; }
  function clearFocus() {
    ['hero', 'apps', 'campus', 'egrid', 'settings', 'grid'].forEach(function (z) { zoneEls(z).forEach(function (el) { el.className = el.className.replace(/\s*\bfocus\b/g, ''); }); });
    tabEls.forEach(function (el) { el.className = el.className.replace(/\s*\bfocus\b/g, ''); });
  }
  function setFocus(z, i) {
    var els = zoneEls(z); if (!els.length) return;
    clearFocus(); zone = z; idx = Math.max(0, Math.min(els.length - 1, i));
    els[idx].className += ' focus';
    if (z === 'apps' || z === 'campus') {              // keep the focused card inside its row
      var inner = els[idx].parentNode, viewW = window.innerWidth - 144, tw = 290;
      var off = Math.max(0, (idx + 1) * tw - viewW);
      inner.style.transform = 'translate3d(' + (-off) + 'px,0,0)';
    }
    if (z === 'campus') for (var q = idx; q < Math.min(els.length, idx + 8); q++) loadImg(els[q]);
    if (z === 'egrid') { for (var q2 = Math.max(0, idx - 4); q2 < Math.min(els.length, idx + 10); q2++) loadImg(els[q2]); scrollEgrid(els[idx]); }
    if (z === 'grid') {                                  // scroll the grid by rows
      var row = Math.floor(idx / COLS), rowH = 200;
      $('grid').style.transform = 'translate3d(0,' + (-Math.max(0, row - 2) * rowH) + 'px,0)';
    }
  }
  function refocus() { setFocus(zone, idx); }
  function setTab(t) {
    tab = t;
    document.body.className = document.body.className.replace(/\btab-\w+/, '').replace(/\s+/g, ' ') + ' tab-' + t;
    tabEls.forEach(function (el) { el.className = 'tab' + (el.getAttribute('data-tab') === t ? ' on' : ''); });
    if (t === 'settings') drawSettings();
    if (t === 'home' && !brandTimer && !booting && new Date().getTime() - brandEnded > 30000) typeBrand();
  }
  function moveVert(dir) {
    var order = zoneOrder().filter(function (z) { return z === 'tabs' || zoneEls(z).length; });
    var at = order.indexOf(zone), to = at + dir;
    if (to < 0 || to >= order.length) return;
    var nz = order[to];
    if (nz === 'tabs') { setFocus('tabs', Math.max(0, tabNames().indexOf(tab))); return; }
    setFocus(nz, nz === 'hero' || nz === 'settings' ? 0 : Math.min(idx, zoneEls(nz).length - 1));
  }
  function moveHoriz(dir) {
    if (zone === 'tabs') {
      var names = tabNames(), n = Math.max(0, Math.min(names.length - 1, idx + dir));
      if (names[n] === 'settings') { setFocus('tabs', n); return; }     // Settings opens with OK (it asks for the PIN)
      setTab(names[n]); setFocus('tabs', n); return;
    }
    if (zone === 'settings') { var r = settingRowsNow[idx]; if (r && r.adj) r.adj(dir); return; }
    setFocus(zone, idx + dir);
  }
  function activate() { var els = zoneEls(zone); if (els[idx]) els[idx].click(); }

  // ── Hero: campus pictures, one at a time ──
  var highlights = [], heroAt = 0, heroLayer = 0;
  function heroShow(i) {
    var h = highlights[i];
    if (!h) {
      document.body.className += document.body.className.indexOf('no-hero') < 0 ? ' no-hero' : '';
      $('hKicker').textContent = ''; $('hTitle').textContent = 'NEXORA'; $('hDesc').textContent = 'Campus digital signage'; $('hDots').innerHTML = ''; return;
    }
    document.body.className = document.body.className.replace(/\s*no-hero/, '');
    heroLayer = 1 - heroLayer;
    var on = $(heroLayer ? 'hbgB' : 'hbgA'), off = $(heroLayer ? 'hbgA' : 'hbgB');
    on.style.backgroundImage = 'url("' + String(h.imageUrl).replace(/"/g, '%22') + '")';
    on.className = 'hbg on'; off.className = 'hbg';
    $('hKicker').textContent = String(h.category || 'On campus').toUpperCase();
    $('hTitle').textContent = h.title;
    $('hDesc').textContent = h.description || 'Now showing on campus signage';
    var dots = ''; for (var k = 0; k < highlights.length; k++) dots += '<i' + (k === i ? ' class="on"' : '') + '></i>';
    $('hDots').innerHTML = dots;
  }
  function heroTick() { if (!visible || booting || !highlights.length) return; heroAt = (heroAt + 1) % highlights.length; heroShow(heroAt); }
  function loadHighlights() {
    var x = new XMLHttpRequest();
    x.open('GET', '/api/v1/device/os-highlights', true); x.timeout = 8000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || x.status !== 200) return;
      try {
        var items = JSON.parse(x.responseText).items || [];
        var sig = JSON.stringify(items), old = JSON.stringify(highlights);
        if (sig === old) return;
        highlights = items; heroAt = 0; heroShow(0);
      } catch (e) {}
    };
    x.send();
  }

  // ── Clock ──
  var lastMinute = -1;
  function tickClock() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes();
    if (m === lastMinute) return;
    lastMinute = m;
    $('clock').textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function setStatus(ok) { $('dot').className = 'dot' + (ok ? ' on' : ''); }

  // ── Idle / countdown ──
  function armIdle() {
    clearTimeout(idleTimer);
    if (!visible || overlayMode || booting) return;
    idleTimer = setTimeout(showSignage, cfg.idleSeconds * 1000);
  }
  function stopBoot() { clearInterval(bootTimer); bootTimer = null; $('banner').textContent = ''; }
  function startCountdown() {
    bootLeft = cfg.bootSeconds;
    if (bootLeft <= 0) { showSignage(); return; }
    var draw = function () { $('banner').textContent = 'NEXORA signage starts in ' + bootLeft + ' s — press any key to stay on the home screen'; };
    draw();
    bootTimer = setInterval(function () { bootLeft--; if (bootLeft <= 0) showSignage(); else draw(); }, 1000);
  }

  // ── Boot video / splash ──
  var bootDone = true, bootWatch = null;
  function endBoot() {
    if (bootDone) return;
    bootDone = true; booting = false; clearTimeout(bootWatch);
    var v = $('bootVideo'); try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
    document.body.className = document.body.className.replace(/\s*booting/, '');
    typeBrand(); startCountdown(); armIdle();
  }
  function splash() {
    $('bootVideo').style.display = 'none';
    var s = $('bootSplash'); s.style.display = 'block';
    setTimeout(function () { s.className = 'show'; }, 30);
    clearTimeout(bootWatch); bootWatch = setTimeout(endBoot, 2600);
  }
  function startBoot() {
    bootDone = false; booting = true;
    document.body.className += ' booting';
    var v = $('bootVideo'), started = false;
    v.onplaying = function () { started = true; clearTimeout(bootWatch); bootWatch = setTimeout(endBoot, 120000); };
    v.onended = endBoot;
    v.onerror = function () { if (!started) splash(); else endBoot(); };
    bootWatch = setTimeout(function () { if (!started) splash(); }, 6000);
    v.style.display = 'block';
    v.src = 'boot.mp4';
    v.muted = false;
    var p = v.play();
    if (p && p.catch) p.catch(function () { v.muted = true; var q = v.play(); if (q && q.catch) q.catch(function () {}); });
  }

  // ── Staff overlay (PIN, then menu; the PIN also opens the Settings tab) ──
  var pinBuf = '', staffEls = [], staffIdx = 0;
  function closeOverlay() { overlayMode = ''; $('overlay').className = ''; armIdle(); }
  function openPin(target) {
    clearTimeout(idleTimer); stopBoot();
    pinTarget = target || ''; overlayMode = 'pin'; pinBuf = ''; padIdx = 4; $('overlay').className = 'show'; drawPin('');
  }
  // On-screen number pad: Google TV and most streaming remotes have no number keys, so the PIN is entered with the D-pad
  var PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', '0', 'OK'], padIdx = 4, padEls = [];
  function pinKey(k) {
    if (k === 'Delete') { pinBuf = pinBuf.slice(0, -1); drawPin(''); }
    else if (k === 'OK') { if (pinBuf.length >= 4) checkPin(); else drawPin('The PIN has at least 4 digits'); }
    else if (pinBuf.length < 8) { pinBuf += k; drawPin(''); }
  }
  function setPadFocus(i) { padIdx = i; padEls.forEach(function (e, k) { e.className = 'pk' + (k === i ? ' focus' : ''); }); }
  function drawPin(err) {
    var pad = '';
    PAD.forEach(function (k, i) { pad += '<div class="pk' + (i === padIdx ? ' focus' : '') + '">' + k + '</div>'; });
    $('card').innerHTML = '<h2>' + (pinTarget === 'settings' ? 'Settings' : 'Staff access') + '</h2><div class="sub">Enter the staff PIN with the pad (arrows and OK), then choose OK. BACK cancels.</div>' +
      '<div class="pin">' + new Array(pinBuf.length + 1).join('•') + '</div><div class="err">' + (err || '') + '</div><div class="pad">' + pad + '</div>';
    padEls = Array.prototype.slice.call($('card').querySelectorAll('.pk'));
    padEls.forEach(function (el, i) { el.onclick = function () { padIdx = i; pinKey(PAD[i]); }; el.onmouseenter = function () { setPadFocus(i); }; });
  }
  function checkPin() {
    var x = new XMLHttpRequest();
    x.open('POST', '/api/v1/device/staff-pin', true);
    x.setRequestHeader('Content-Type', 'application/json');
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var ok = false; try { ok = JSON.parse(x.responseText).ok === true; } catch (e) {}
      if (ok) {
        if (pinTarget === 'settings') { closeOverlay(); setTab('settings'); setFocus('settings', 0); }
        else openStaff();
      } else { pinBuf = ''; drawPin(x.status === 429 ? 'Too many attempts — wait a minute' : (x.status === 0 ? 'Server not reachable' : 'Wrong PIN')); }
    };
    x.send(JSON.stringify({ pin: pinBuf }));
  }
  function openStaff() {
    overlayMode = 'staff'; staffIdx = 0; $('overlay').className = 'show';
    var items = [
      ['Show NEXORA signage now', function () { closeOverlay(); showSignage(); }],
      ['Open settings', function () { closeOverlay(); setTab('settings'); setFocus('settings', 0); }],
      ['Re-pair this TV (new pairing code)', function () { closeOverlay(); toLoader('repair'); }],
      ['Change server address', function () { drawServerForm(); }],
      ['Restart DYPIU OS', function () { toLoader('reload'); }],
      [isAndroid ? 'Open Android settings' : 'Exit to LG home screen', function () { toLoader('lgHome'); }],
      ['Close', function () { closeOverlay(); }]
    ];
    if (isPi) items.splice(5, 1);                // no TV system to exit to on a Pi board
    var html = '<h2>Staff menu</h2><div class="sub">DYPIU OS screen ' + OS_UI_VERSION + ' · app ' + esc(loaderState.loaderVersion || '?') + '</div>';
    items.forEach(function (it) { html += '<div class="sbtn">' + esc(it[0]) + '</div>'; });
    html += '<div class="about">Server: ' + esc(loaderState.server) + '<br>Screen: ' + esc(loaderState.screen || loaderState.screenName || 'not paired yet') +
      '<br>Update: ' + esc(loaderState.updateLog || 'none yet') + '</div>';
    $('card').innerHTML = html;
    staffEls = Array.prototype.slice.call($('card').querySelectorAll('.sbtn'));
    staffEls.forEach(function (el, i) { el.onclick = items[i][1]; el.onmouseenter = function () { setStaffFocus(i); }; });
    setStaffFocus(0);
  }
  function setStaffFocus(i) { staffIdx = i; staffEls.forEach(function (e, k) { e.className = 'sbtn' + (k === i ? ' focus' : ''); }); }
  function drawServerForm() {
    overlayMode = 'form';
    $('card').innerHTML = '<h2>Server address</h2><div class="sub">Example: http://10.100.0.39:5000</div>' +
      '<input id="srvIn" type="text"><div class="sbtn focus" id="srvSave">Save and restart</div><div class="sbtn" id="srvCancel">Cancel</div>';
    $('srvIn').value = loaderState.server || '';
    $('srvSave').onclick = function () {
      var v = $('srvIn').value.trim(); if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v;
      toLoader('setServer', { url: v });
    };
    $('srvCancel').onclick = function () { openStaff(); };
    $('srvIn').focus();
  }

  // ── Keys ──
  var BACK = [461, 27, 8, 10009];
  function onKey(code) {
    if (booting) { endBoot(); return true; }
    if (code === 405 || (isPi && code === 89)) { if (!overlayMode) openPin(''); return true; }           // YELLOW (Y on a keyboard)
    if (overlayMode === 'pin') {
      if (code >= 48 && code <= 57) { padIdx = 11; pinKey(String(code - 48)); }               // a keyboard: type, then Enter
      else if (code === 37) { if (padIdx % 3 > 0) setPadFocus(padIdx - 1); }
      else if (code === 39) { if (padIdx % 3 < 2) setPadFocus(padIdx + 1); }
      else if (code === 38) { if (padIdx >= 3) setPadFocus(padIdx - 3); }
      else if (code === 40) { if (padIdx < 9) setPadFocus(padIdx + 3); }
      else if (code === 13) pinKey(PAD[padIdx]);
      else if (BACK.indexOf(code) >= 0) closeOverlay();
      return true;
    }
    if (overlayMode === 'staff') {
      if (code === 38 || code === 37) setStaffFocus(Math.max(0, staffIdx - 1));
      else if (code === 40 || code === 39) setStaffFocus(Math.min(staffEls.length - 1, staffIdx + 1));
      else if (code === 13) staffEls[staffIdx].click();
      else if (BACK.indexOf(code) >= 0) closeOverlay();
      return true;
    }
    if (overlayMode === 'event') { if (code === 13 || BACK.indexOf(code) >= 0) closeOverlay(); return true; }
    if (overlayMode === 'form') { if (BACK.indexOf(code) >= 0 && document.activeElement && document.activeElement.id !== 'srvIn') openStaff(); return false; }
    stopBoot(); armIdle();
    if (code === 39) moveHoriz(1);
    else if (code === 37) moveHoriz(-1);
    else if (code === 40) {
      if (zone === 'egrid') { var en = idx + ECOLS; if (en < egridEls.length) setFocus('egrid', en); else if (idx < egridEls.length - 1) setFocus('egrid', egridEls.length - 1); }
      else if (zone === 'settings') setFocus('settings', idx + 1);
      else if (zone === 'grid') { var n = idx + COLS; if (n < gridEls.length) setFocus('grid', n); else if (idx < gridEls.length - 1) setFocus('grid', gridEls.length - 1); }
      else moveVert(1);
    }
    else if (code === 38) {
      if (zone === 'egrid' && idx >= ECOLS) setFocus('egrid', idx - ECOLS);
      else if (zone === 'settings' && idx > 0) setFocus('settings', idx - 1);
      else if (zone === 'grid' && idx >= COLS) setFocus('grid', idx - COLS);
      else moveVert(-1);
    }
    else if (code === 13) activate();
    else if (BACK.indexOf(code) >= 0 && tab !== 'home') { setTab('home'); setFocus('tabs', 0); }
    return true; // BACK never closes DYPIU OS
  }
  document.addEventListener('keydown', function (e) { if (onKey(e.keyCode)) e.preventDefault(); });
  document.addEventListener('mousemove', function () { if (visible && !overlayMode && !booting) { stopBoot(); armIdle(); } });

  // ── Config from the server (same origin, so no CORS) ──
  function loadConfig() {
    var x = new XMLHttpRequest();
    x.open('GET', '/api/v1/device/os-config?platform=' + (isAndroid ? 'android' : 'webos'), true);
    x.timeout = 8000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status === 200) {
        try {
          var c = JSON.parse(x.responseText).config;
          if (c && c.apps) {
            var changed = JSON.stringify(c) !== JSON.stringify(cfg);
            cfg = c; lsSet('dypiuos_cfg', JSON.stringify(c));
            if (changed) { renderBrand(); applyTheme(); renderApps(); }
          }
          setStatus(true);
        } catch (e) { setStatus(false); }
      } else setStatus(false);
    };
    x.send();
  }

  // ── Self-refresh: when files in this repo change on the server, reload the screen (no reinstall, no reboot) ──
  var fileSig = '';
  function checkFiles(manual) {
    var files = ['index.html', 'os.css', 'os.js', 'apps.json'], got = [], n = 0;
    files.forEach(function (f, i) {
      var x = new XMLHttpRequest();
      x.open('HEAD', f + '?c=' + new Date().getTime(), true);
      x.timeout = 8000;
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        got[i] = x.status === 200 ? (x.getResponseHeader('ETag') || x.getResponseHeader('Last-Modified') || '') : '';
        if (++n < files.length) return;
        for (var k = 0; k < got.length; k++) if (!got[k]) return;
        var sig = got.join('|');
        if (!fileSig) fileSig = sig;
        else if (sig !== fileSig && (manual || (!overlayMode && !booting))) location.href = location.pathname;
      };
      x.send();
    });
  }

  // ── Messages from the loader ──
  window.addEventListener('message', function (e) {
    var m = e.data; if (!m || m.type !== 'dypiu-os-loader') return;
    if (m.event === 'state') { loaderState = m; if (tab === 'settings') drawSettings(); }
    else if (m.event === 'apps') {                                 // Android: the apps installed on this device
      var sig = JSON.stringify(m.list || []);
      if (sig !== appSig) {
        appSig = sig; catalog = []; hasIcon = {};
        (m.list || []).forEach(function (a) { catalog.push({ id: a.id, title: a.title, glyph: a.glyph || '' }); if (!a.glyph) hasIcon[a.id] = 1; });
        if (isPi) {                                                // show the Apps tab and button only when the board has apps
          var has = catalog.length > 0;
          tabEls.forEach(function (el) { if (el.getAttribute('data-tab') === 'apps') el.style.display = has ? '' : 'none'; });
          heroEls = has ? [$('btnOpen'), $('btnApps')] : [$('btnOpen')];
        }
        renderApps();
      }
    }
    else if (m.event === 'system') { sysInfo = m.data; if (tab === 'settings') drawSettings(); }
    else if (m.event === 'key') { onKey(m.code); }                 // keys the web page never sees (Android BACK, yellow)
    else if (m.event === 'update') {
      clearTimeout(updTimer); upd = m; if (tab === 'settings') drawSettings();
      if (m.state === 'installed') toast('Update installed — the app restarts in a moment');
    }
    else if (m.event === 'launchResult') { if (!m.ok) toast((launchTitle[m.id] || m.id) + ' is not installed on this TV'); }
    else if (m.event === 'show') {
      visible = true; document.body.className = document.body.className.replace(/\s*os-hidden/g, '');
      lastMinute = -1; tickClock(); loadConfig(); loadHighlights(); loadEvents(); loadNotices(); checkFiles(); typeBrand(); armIdle();
    }
    else if (m.event === 'hide') { visible = false; if (!/os-hidden/.test(document.body.className)) document.body.className += ' os-hidden'; clearTimeout(idleTimer); stopBoot(); }
    else if (m.event === 'staff') { openPin(''); }
  });

  // ── Start ──
  tabEls = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  tabEls.forEach(function (el) {
    el.onclick = function () { selectTab(el.getAttribute('data-tab')); };
    if (el.getAttribute('data-tab') === 'events' && !prefs.events) el.style.display = 'none';
    if (el.getAttribute('data-tab') === 'apps' && isPi) el.style.display = 'none';
  });
  heroEls = isPi ? [$('btnOpen')] : [$('btnOpen'), $('btnApps')];
  $('btnOpen').onclick = function () { showSignage(); };
  $('btnApps').onclick = function () { setTab('apps'); setFocus('grid', 0); };
  document.body.className += ' tab-home';
  applyTheme(); renderBrand(); renderApps(); renderEvents(); heroShow(0); tickClock(); setTab('home'); setFocus('hero', 0);
  setInterval(tickClock, 15000);
  setInterval(function () {                       // keep the name animation alive: restart it if it ever stalls, replay it now and then
    var now = new Date().getTime();
    if (brandTimer && now - brandLast > 3500) typeBrand();
    else if (!brandTimer && visible && !booting && !overlayMode && tab === 'home' && now - brandEnded > 60000) typeBrand();
  }, 2000);
  setInterval(heroTick, 9000);
  setInterval(function () { if (visible) { loadConfig(); loadHighlights(); checkFiles(); } }, 600000);
  setInterval(function () { if (visible) loadEvents(); }, 180000);
  setInterval(function () { if (visible) loadNotices(); }, 10000);      // a new or removed notice reaches the tape within ~10 s
  loadCatalog(); loadConfig(); loadHighlights(); loadEvents(); loadNotices(); checkFiles();
  toLoader('os-ready'); toLoader('getState');
  if (params.boot === '1') startBoot(); else { typeBrand(); startCountdown(); armIdle(); }
})();
