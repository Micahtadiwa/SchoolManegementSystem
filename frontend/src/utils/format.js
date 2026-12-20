import { formatMoney } from '@smc/shared';

export { formatMoney };

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function formatLongDate(date = new Date()) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

export function formatShortDate(value) {
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(value));
}

/** "5 min ago", "3 h ago", "2 days ago" */
export function timeAgo(value, now = Date.now()) {
  const diff = Math.max(0, now - new Date(value).getTime());
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function formatNumber(n) {
  return new Intl.NumberFormat().format(n);
}

export function initials(person) {
  if (!person) return '?';
  const first = person.firstName ?? person.name?.split(' ')[0] ?? '';
  const last = person.lastName ?? person.name?.split(' ').slice(-1)[0] ?? '';
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase() || '?';
}

export function fullName(person) {
  return [person?.firstName, person?.lastName].filter(Boolean).join(' ');
}

/** "12 Mar 2027" — for plain dates the API sends as ISO strings. Empty for null. */
export function formatDate(value) {
  if (!value) return '';
  // Plain dates (YYYY-MM-DD…T00:00:00Z) are shown in UTC so they don't shift a day.
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(value),
  );
}

/** "12 Mar 2027, 14:05" in the viewer's time zone. */
export function formatDateTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

/** Money from integer cents; '—' when missing. */
export function formatCents(cents, currency = 'USD') {
  return Number.isInteger(cents) ? formatMoney(cents, currency) : '—';
}

/** Today's date as YYYY-MM-DD in the viewer's time zone (for date inputs). */
export function todayIso(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
