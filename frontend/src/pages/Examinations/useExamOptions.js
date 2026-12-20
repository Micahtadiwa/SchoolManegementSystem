import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';

/** Years (with terms), the year's classes, grades, subjects, staff and venues. */
export function useExamOptions(yearId) {
  return useAsync(() => examService.options(yearId || undefined), yearId ?? '');
}

/** Filters kept in the URL (?year=&term=…) so a page can be shared and survives reloads. */
export function useUrlFilters(keys) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? '']));
  const set = useCallback(
    (changes) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [values, set];
}

export const yearOptions = (years = []) => years.map((y) => ({ value: y.id, label: `${y.name}${y.isCurrent ? ' (active)' : y.archivedAt ? ' (archived)' : ''}` }));
export const termOptions = (year, all = 'All terms') => [{ value: '', label: all }, ...(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))];

const utc = (iso) => new Date(`${iso}T00:00:00Z`);
/** "Mon 21 Dec" */
export const dayLabel = (iso) => (iso ? new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utc(iso)) : '—');
/** "Monday" */
export const weekdayLabel = (iso) => new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(utc(iso));
/** "21 Dec 2026" */
export const dateLabel = (iso) => (iso ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(iso)) : '—');
export const rangeLabel = (a, b) => (a === b ? dateLabel(a) : `${dateLabel(a)} – ${dateLabel(b)}`);
export const addDays = (iso, n) => new Date(utc(iso).getTime() + n * 86400000).toISOString().slice(0, 10);
/** Monday of the week containing iso. */
export const weekStart = (iso) => addDays(iso, -((utc(iso).getUTCDay() + 6) % 7));
export const monthStart = (iso) => `${iso.slice(0, 7)}-01`;
export const durationText = (m) => (m == null ? '—' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
export const slotText = (e) => (e.startTime ? `${e.startTime}–${e.endTime}` : 'Time not set');
export const paperName = (p) => `${p.subject?.name ?? p.subject} · Paper ${p.paperNumber}`;
