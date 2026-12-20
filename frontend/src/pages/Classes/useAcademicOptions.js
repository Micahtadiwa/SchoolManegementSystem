import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { academicService } from '../../services/academicService.js';

// The module's choices (years, grades, subjects, teachers, streams) are loaded
// once and shared by every Classes page; refreshAcademicOptions() reloads them
// after a change (a new year, a grade switched off, a new subject …).
let cache = null;
let pending = null;
const listeners = new Set();

function load() {
  pending ??= academicService.options().then(
    (data) => {
      cache = data;
      pending = null;
      listeners.forEach((fn) => fn({ data, error: null }));
      return data;
    },
    (error) => {
      pending = null;
      listeners.forEach((fn) => fn({ data: cache, error }));
      throw error;
    },
  );
  return pending;
}

export function refreshAcademicOptions() {
  return load().catch(() => null);
}

export function useAcademicOptions() {
  const [state, setState] = useState({ data: cache, error: null });
  useEffect(() => {
    listeners.add(setState);
    if (!cache) load().catch(() => {});
    return () => listeners.delete(setState);
  }, []);
  return { options: state.data, error: state.error, reload: refreshAcademicOptions };
}

/**
 * The academic year a page shows: `?year=` in the address bar, else the
 * school's active year, else the newest year. Returns [yearId, setYearId, year].
 */
export function useYearParam(options) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('year');
  const years = options?.years ?? [];
  const yearId = (asked && years.some((y) => y.id === asked) ? asked : null) ?? options?.activeYearId ?? years[0]?.id ?? null;
  const setYearId = useCallback(
    (id) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (id) next.set('year', id);
          else next.delete('year');
          next.delete('page');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [yearId, setYearId, years.find((y) => y.id === yearId) ?? null];
}

/** "2027 (active)", "2026 · archived" for year pickers. */
export const yearLabel = (y) => `${y.name}${y.isCurrent ? ' (active)' : y.archivedAt ? ' · archived' : ''}`;
