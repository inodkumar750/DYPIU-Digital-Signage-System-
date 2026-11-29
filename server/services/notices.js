import { pool } from '../db.js';

/** Notices pushed from the admin panel; shown as the tape on the DYPIU OS home screen. */
export const NOTICE_LEVELS = ['info', 'important', 'urgent'];

const COLS = `id, message, level, is_active, created_by,
  DATE_FORMAT(starts_at, '%Y-%m-%dT%H:%i:%sZ') AS starts_at,
  DATE_FORMAT(ends_at, '%Y-%m-%dT%H:%i:%sZ') AS ends_at,
  DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at`;

function serialize(r) {
  return {
    id: r.id,
    message: r.message,
    level: r.level,
    isActive: Boolean(r.is_active),
    startsAt: r.starts_at || null,
    endsAt: r.ends_at || null,
    createdBy: r.created_by || '',
    createdAt: r.created_at,
  };
}

/** Everything, newest first (admin list). Times are stored and returned in UTC. */
export async function listNotices() {
  const [rows] = await pool.query(`SELECT ${COLS} FROM tv_notices ORDER BY created_at DESC LIMIT 300`);
  return rows.map(serialize);
}

/** Only what is live right now: switched on and inside its optional time window. Urgent first. */
export async function listLiveNotices() {
  const [rows] = await pool.query(
    `SELECT ${COLS} FROM tv_notices
      WHERE is_active = 1
        AND (starts_at IS NULL OR starts_at <= UTC_TIMESTAMP())
        AND (ends_at IS NULL OR ends_at >= UTC_TIMESTAMP())
      ORDER BY FIELD(level, 'urgent', 'important', 'info'), created_at DESC LIMIT 20`
  );
  return rows.map(serialize);
}

/** ISO string -> 'YYYY-MM-DD HH:MM:SS' in UTC, or null. Returns undefined when the value is not a valid date. */
export function toUtcSql(value) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}
