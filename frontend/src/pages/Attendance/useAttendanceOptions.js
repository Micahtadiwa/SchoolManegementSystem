import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { attendanceService } from '../../services/attendanceService.js';
import { useAsync } from '../../hooks/useAsync.js';

/** Years (with terms) and the classes this user may see / mark, for the chosen year. */
export function useAttendanceOptions(yearId) {
  return useAsync(() => attendanceService.options(yearId || undefined), yearId ?? '');
}

/** Filters kept in the URL (?year=&term=&class=&date=…) so a page can be shared and survives reloads. */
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
export const termOptions = (year, all = 'Whole year') => [{ value: '', label: all }, ...(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))];
export const rateText = (r) => (r == null ? '—' : `${r}%`);
/** "Fri 18 Dec" for a YYYY-MM-DD day. */
export const dayLabel = (iso) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
export const monthLabel = (ym) => new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-01T00:00:00Z`));
