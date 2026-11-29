import { config } from '../config.js';

/**
 * Events from the UniSync portal for the DYPIU OS home screen. UniSync decides which events may be shown
 * (public, approved, "Show on campus TVs" switch on); this just caches that list so every TV doesn't hit UniSync.
 */
const TTL_MS = 2 * 60_000;
let cache = { at: 0, events: [], ok: false };
let inflight = null;

function absolute(url, base) {
  if (!url) return '';
  const s = String(url);
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  return `${base}${s.startsWith('/') ? '' : '/'}${s}`;
}

async function refresh() {
  const base = config.unisyncUrl;
  const res = await fetch(`${base}/api/public/tv-events`, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`UniSync answered ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json?.events) ? json.events : [];
  return list.slice(0, 300).map((e) => ({
    id: String(e.id),
    title: String(e.title || '').slice(0, 160),
    category: String(e.category || ''),
    venue: String(e.venue || ''),
    startDate: e.startDate || null,
    endDate: e.endDate || null,
    organizerName: String(e.organizerName || ''),
    state: e.state === 'live' || e.state === 'past' ? e.state : 'upcoming',
    imageUrl: absolute(e.coverImage, base),
  }));
}

/** Returns the cached list; on a UniSync outage keeps serving the last good list (stale-while-error). */
export async function getUnisyncEvents() {
  if (!config.unisyncUrl) return { ok: false, events: [] };
  if (Date.now() - cache.at < TTL_MS) return { ok: cache.ok, events: cache.events };
  if (!inflight) {
    inflight = refresh()
      .then((events) => {
        cache = { at: Date.now(), events, ok: true };
      })
      .catch((err) => {
        console.warn('UniSync events fetch failed:', err.message);
        // retry in 30 s instead of hammering a down server; keep whatever we had
        cache = { at: Date.now() - (TTL_MS - 30_000), events: cache.events, ok: cache.events.length > 0 };
      })
      .finally(() => {
        inflight = null;
      });
  }
  await inflight;
  return { ok: cache.ok, events: cache.events };
}
