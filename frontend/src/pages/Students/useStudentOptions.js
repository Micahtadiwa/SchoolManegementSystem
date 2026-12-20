import { useCallback, useEffect, useState } from 'react';
import { SCHOOL_PHASE_LABELS } from '@smc/shared';
import { studentService } from '../../services/studentService.js';

// Options rarely change: share one request between the pages of the module.
let cache = null;

/** Class levels, academic years, streams and numbering for the student forms and filters. */
export function useStudentOptions() {
  const [state, setState] = useState(() => ({ options: cache, loading: !cache, error: null }));

  const load = useCallback((force = false) => {
    if (cache && !force) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    studentService.options().then(
      (options) => {
        cache = options;
        setState({ options, loading: false, error: null });
      },
      (error) => setState((s) => ({ ...s, loading: false, error })),
    );
  }, []);

  useEffect(() => load(), [load]);
  return { ...state, reload: () => load(true) };
}

/** After registering in a new year or stream the options change. */
export function clearStudentOptions() {
  cache = null;
}

/** Levels grouped for a <select>: Primary (Grade 1–7) and Secondary (Form 1–6). */
export function levelOptions(levels = []) {
  return levels.map((l) => ({ value: String(l.id), label: l.name, group: SCHOOL_PHASE_LABELS[l.phase] ?? l.phase }));
}
