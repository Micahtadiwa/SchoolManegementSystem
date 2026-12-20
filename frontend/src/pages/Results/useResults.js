import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';

export { useUrlFilters, yearOptions, termOptions, dateLabel } from '../Examinations/useExamOptions.js';

/** Years (with terms), the year's exams with papers, classes in scope, subjects, grades. */
export function useResultsOptions(yearId) {
  return useAsync(() => resultsService.options(yearId || undefined), yearId ?? '');
}

/** "72.5%" or "—" */
export const pct = (n) => (n == null ? '—' : `${Number(n).toFixed(n % 1 === 0 ? 0 : 1)}%`);
/** "45 / 50" */
export const scoreText = (score, max) => (score == null ? '—' : `${score} / ${max}`);
export const positionText = (p, of) => (p == null ? '—' : `${p}${of ? ` of ${of}` : ''}`);
/** What a subject cell shows when there is no score. */
export const STATE_SHORT = { absent: 'Absent', exempt: 'Exempt', missing: 'Not entered' };

export const examOptions = (exams = [], termId) =>
  exams.filter((e) => !termId || e.term.id === termId).map((e) => ({ value: e.id, label: `${e.name} · ${e.term.name}`, group: e.resultsStatusLabel }));
