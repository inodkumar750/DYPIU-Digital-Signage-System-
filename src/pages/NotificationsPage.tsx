import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  createNoticeApi,
  deleteNoticeApi,
  getNotices,
  NoticeLevel,
  TvNotice,
  updateNoticeApi,
} from '../api/signageApi';

interface NotificationsPageProps {
  pushToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

const LEVELS: { id: NoticeLevel; label: string; hint: string; chip: string }[] = [
  { id: 'info', label: 'Info', hint: 'Normal campus news', chip: 'bg-blue-50 text-blue-700' },
  { id: 'important', label: 'Important', hint: 'Highlighted in gold', chip: 'bg-amber-50 text-amber-700' },
  { id: 'urgent', label: 'Urgent', hint: 'Red, shown first', chip: 'bg-red-50 text-red-700' },
];

/** ISO (UTC) -> value for <input type="datetime-local"> in the viewer's own time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function whenText(n: TvNotice): { label: string; live: boolean } {
  const now = Date.now();
  const start = n.startsAt ? new Date(n.startsAt).getTime() : null;
  const end = n.endsAt ? new Date(n.endsAt).getTime() : null;
  if (!n.isActive) return { label: 'Switched off', live: false };
  if (start && start > now) return { label: `Starts ${new Date(start).toLocaleString()}`, live: false };
  if (end && end < now) return { label: 'Expired', live: false };
  return { label: end ? `On TVs until ${new Date(end).toLocaleString()}` : 'On TVs now', live: true };
}

interface FormState {
  id: string | null;
  message: string;
  level: NoticeLevel;
  startsAt: string;
  endsAt: string;
}

const EMPTY: FormState = { id: null, message: '', level: 'info', startsAt: '', endsAt: '' };

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ pushToast }) => {
  const [items, setItems] = useState<TvNotice[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setItems(await getNotices());
    } catch {
      /* the global handler already reports connectivity / auth problems */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const save = async () => {
    const message = form.message.trim();
    if (!message) {
      pushToast('Type the notification text first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const existing = form.id ? items.find((i) => i.id === form.id) : null;
      const body = {
        message,
        level: form.level,
        isActive: existing ? existing.isActive : true,
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt),
      };
      if (form.id) await updateNoticeApi(form.id, body);
      else await createNoticeApi(body);
      pushToast(form.id ? 'Notification updated.' : 'Notification pushed to the TVs. It appears within a minute.', 'success');
      setForm(EMPTY);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save the notification.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (n: TvNotice) => {
    try {
      await updateNoticeApi(n.id, { message: n.message, level: n.level, isActive: !n.isActive, startsAt: n.startsAt, endsAt: n.endsAt });
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not change the notification.', 'error');
    }
  };

  const remove = async (n: TvNotice) => {
    if (!window.confirm('Delete this notification? It will disappear from the TVs.')) return;
    try {
      await deleteNoticeApi(n.id);
      if (form.id === n.id) setForm(EMPTY);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not delete the notification.', 'error');
    }
  };

  const edit = (n: TvNotice) =>
    setForm({ id: n.id, message: n.message, level: n.level, startsAt: toLocalInput(n.startsAt), endsAt: toLocalInput(n.endsAt) });

  const liveCount = items.filter((n) => whenText(n).live).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#290044] flex items-center gap-2">
            <Bell className="w-6 h-6 text-[#8A2A78]" /> Notifications
          </h1>
          <p className="text-sm text-[#645573] mt-1">
            What is going on in campus. Notifications scroll as a tape along the bottom of the DYPIU OS home screen on every TV.
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm text-[#645573]">
          <span>
            <span className="font-semibold text-emerald-600">{liveCount}</span> showing on TVs
          </span>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8E2EE] bg-white text-xs font-medium hover:border-[#8A2A78]/50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="bg-white border border-[#E8E2EE] rounded-xl p-4 space-y-4 xl:order-2">
          <h2 className="text-sm font-bold text-[#290044]">{form.id ? 'Edit notification' : 'New notification'}</h2>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#645573]">Text</span>
            <textarea
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              maxLength={500}
              rows={3}
              placeholder="e.g. Hackathon finals today at 4 PM in the Auditorium"
              className="w-full px-3 py-2 text-sm bg-[#FAF8FC] border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
            />
            <span className="block text-right text-[10px] text-[#645573]">{form.message.length}/500</span>
          </label>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#645573]">Level</span>
            <div className="grid grid-cols-3 gap-1.5">
              {LEVELS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setForm({ ...form, level: l.id })}
                  title={l.hint}
                  className={`px-2 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    form.level === l.id ? 'bg-[#EEE3B0] border-[#EEE3B0] text-[#290044]' : 'bg-white border-[#E8E2EE] text-[#645573] hover:border-[#8A2A78]/50'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <span className="block text-[11px] text-[#645573]">{LEVELS.find((l) => l.id === form.level)?.hint}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#645573]">Show from (optional)</span>
              <input
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-[#FAF8FC] border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#645573]">Remove automatically at (optional)</span>
              <input
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-[#FAF8FC] border border-[#E8E2EE] rounded-lg focus:outline-none focus:border-[#8A2A78]"
              />
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#500071] text-white text-sm font-semibold hover:bg-[#8A2A78] disabled:opacity-60"
            >
              <Plus className="w-4 h-4" /> {form.id ? 'Save changes' : 'Push to TVs'}
            </button>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(EMPTY)}
                className="px-4 py-2.5 rounded-lg border border-[#E8E2EE] text-sm text-[#645573] hover:bg-[#FAF8FC]"
              >
                Cancel
              </button>
            )}
          </div>
        </section>

        <section className="xl:col-span-2 xl:order-1 bg-white border border-[#E8E2EE] rounded-xl overflow-hidden">
          <div className="divide-y divide-[#F1ECF6]">
            {loaded && items.length === 0 && (
              <div className="p-10 text-center text-sm text-[#645573]">No notifications yet. Write one on the right and push it to the TVs.</div>
            )}
            {items.map((n) => {
              const when = whenText(n);
              const level = LEVELS.find((l) => l.id === n.level) || LEVELS[0];
              return (
                <div key={n.id} className="flex items-start gap-3 p-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[#290044] break-words">{n.message}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#645573]">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${level.chip}`}>{level.label}</span>
                      <span className={when.live ? 'text-emerald-600 font-semibold' : ''}>{when.label}</span>
                      {n.createdBy && <span>· by {n.createdBy}</span>}
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#645573] cursor-pointer shrink-0" title="Show on the TVs">
                    <input type="checkbox" checked={n.isActive} onChange={() => toggleActive(n)} className="accent-[#500071]" />
                    On
                  </label>
                  <button type="button" onClick={() => edit(n)} className="p-2 rounded-lg text-[#645573] hover:bg-[#FAF8FC]" title="Edit">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => remove(n)} className="p-2 rounded-lg text-red-600 hover:bg-red-50" title="Delete">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
