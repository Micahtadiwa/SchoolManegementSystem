import { useEffect, useState } from 'react';
import { noticeService } from '../../services/noticeService.js';
import { useAsync } from '../../hooks/useAsync.js';

export { useUrlFilters } from '../Examinations/useExamOptions.js';

/** Categories, priorities, what this user may publish to, grades and classes in reach. */
export function useNoticeOptions() {
  return useAsync(() => noticeService.options(), 'notice-options');
}

/** Tell the sidebar badge (and other open lists) that read state or notices changed. */
export const NOTICES_CHANGED = 'smc:notices-changed';
export const announceNoticesChanged = () => window.dispatchEvent(new Event(NOTICES_CHANGED));

/** Unread notices for the sidebar badge: refreshed every minute, on focus and after changes. */
export function useNoticeUnread(enabled = true) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const load = () => noticeService.unreadCount().then((n) => live && setUnread(n)).catch(() => {});
    load();
    const timer = setInterval(load, 60_000);
    window.addEventListener(NOTICES_CHANGED, load);
    window.addEventListener('focus', load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener(NOTICES_CHANGED, load);
      window.removeEventListener('focus', load);
    };
  }, [enabled]);
  return unread;
}

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const formatDate = (v) => (v ? dateFmt.format(new Date(v)) : '—');
export const formatDateTime = (v) => (v ? dateTimeFmt.format(new Date(v)) : '—');

/** ISO time → value for <input type="datetime-local"> (local time). */
export function toLocalInput(v) {
  if (!v) return '';
  const d = new Date(v);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** <input type="datetime-local"> value → ISO (or null). */
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

/** Reads a File as a data URL. */
export function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The file could not be read'));
    reader.readAsDataURL(file);
  });
}
