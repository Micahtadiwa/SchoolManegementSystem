import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';

export { useUrlFilters, yearOptions } from '../Examinations/useExamOptions.js';

/** Years and terms, the year's timetables, classes, subjects, staff, rooms, periods and school days. */
export function useTimetableOptions(yearId) {
  return useAsync(() => timetableService.options(yearId || undefined), yearId ?? '');
}

/** The timetable to open for a term: the one asked for, else the current term's, else the latest. */
export function pickTimetable(options, termId) {
  const list = options?.timetables ?? [];
  if (termId) return list.find((t) => t.term.id === termId) ?? null;
  return list.find((t) => t.term.isCurrent) ?? list.find((t) => t.status === 'published') ?? list[list.length - 1] ?? null;
}
/** The term to show: the one asked for, else the current timetable's / current term. */
export function pickTerm(year, termId, timetable) {
  if (!year) return null;
  return year.terms.find((t) => t.id === termId) ?? (timetable ? year.terms.find((t) => t.id === timetable.term.id) : null) ?? year.terms.find((t) => t.isCurrent) ?? year.terms[0] ?? null;
}

export const termOptions = (year, timetables = []) =>
  (year?.terms ?? []).map((t) => {
    const tt = timetables.find((x) => x.term.id === t.id);
    return { value: t.id, label: `${t.name}${tt ? ` · ${tt.statusLabel}` : ' · no timetable'}` };
  });
