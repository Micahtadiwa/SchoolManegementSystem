import { useEffect, useState } from 'react';
import { formatMoney, toCents } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';

export { useUrlFilters, yearOptions } from '../Examinations/useExamOptions.js';

/** Years, terms, classes, grades, fee items, structures, currencies, settings and what this user may do. */
export function useFeeOptions(yearId) {
  return useAsync(() => feeService.options(yearId || undefined), yearId ?? '');
}

/** "$1,234.50" / "ZWG 500.00". Always one currency: never add amounts of different currencies. */
export const money = (cents, currency) => (cents == null ? '—' : formatMoney(cents, currency));

/** Cents → "12.50" for an amount field. */
export const centsToInput = (cents) => (cents == null ? '' : (cents / 100).toFixed(2));
/** "12.5" → 1250, '' → null, invalid → NaN (so the form can say so). */
export function inputToCents(text) {
  if (text === '' || text == null) return null;
  const c = toCents(String(text));
  return c == null || c < 0 ? Number.NaN : c;
}

export const termOptions = (year) => (year?.terms ?? []).map((t) => ({ value: t.id, label: `${t.name}${t.isCurrent ? ' (current)' : ''}` }));
export const currentTerm = (year) => year?.terms.find((t) => t.isCurrent) ?? year?.terms[year.terms.length - 1] ?? null;

/** A value that follows `value` after `delay` ms without changes (search boxes). */
export function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/** CSV from a header row + value rows (arrays). Amounts go out as plain "150.00" with the currency in its own column. */
export function exportRows(filename, header, rows) {
  downloadCsv(filename, header.map((h, i) => ({ header: h, value: (r) => r[i] })), rows);
}
export const plainAmount = (cents) => (cents / 100).toFixed(2);
