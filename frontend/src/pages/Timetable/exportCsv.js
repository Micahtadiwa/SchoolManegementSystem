import { WEEKDAY_LABELS } from '@smc/shared';
import { downloadCsv } from '../../utils/csv.js';

/** One row per lesson, in day and period order. */
export function exportLessons(filename, { periods, days, lessons }, { withClass = true } = {}) {
  const order = new Map(periods.map((p, i) => [p.id, i]));
  const byId = new Map(periods.map((p) => [p.id, p]));
  const rows = [...lessons].sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || order.get(a.periodId) - order.get(b.periodId) || a.className.localeCompare(b.className));
  downloadCsv(filename, [
    { header: 'Day', value: (l) => WEEKDAY_LABELS[l.day] },
    { header: 'Period', value: (l) => byId.get(l.periodId)?.name },
    { header: 'Start', value: (l) => byId.get(l.periodId)?.startTime },
    { header: 'End', value: (l) => byId.get(l.periodId)?.endTime },
    ...(withClass ? [{ header: 'Class', value: (l) => l.className }] : []),
    { header: 'Subject', value: (l) => l.subject.name },
    { header: 'Teacher', value: (l) => l.teacher?.name ?? '' },
    { header: 'Room', value: (l) => l.room?.name ?? '' },
  ], rows);
}

export const safeName = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
