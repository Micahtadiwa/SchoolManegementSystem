import { useCallback, useEffect, useState } from 'react';
import { staffService } from '../../services/staffService.js';

// Shared between the module's pages; cleared after anything that changes them.
let cache = null;
const listeners = new Set();

/** Departments, subjects, class levels, academic years and streams for the staff forms and filters. */
export function useStaffOptions() {
  const [state, setState] = useState(() => ({ options: cache, loading: !cache, error: null }));

  const load = useCallback((force = false) => {
    if (cache && !force) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    staffService.options().then(
      (options) => {
        cache = options;
        listeners.forEach((fn) => fn(options));
      },
      (error) => setState((s) => ({ ...s, loading: false, error })),
    );
  }, []);

  useEffect(() => {
    const fn = (options) => setState({ options, loading: false, error: null });
    listeners.add(fn);
    load();
    return () => listeners.delete(fn);
  }, [load]);

  return { ...state, reload: () => load(true) };
}

/** Call after creating departments, subjects or classes so forms see them. */
export function refreshStaffOptions() {
  cache = null;
  staffService.options().then((options) => {
    cache = options;
    listeners.forEach((fn) => fn(options));
  }, () => {});
}

export const departmentOptions = (departments = [], currentId = null) =>
  departments
    .filter((d) => d.isActive || d.id === currentId)
    .map((d) => ({ value: d.id, label: d.isActive ? d.name : `${d.name} (inactive)`, group: d.kind === 'academic' ? 'Academic' : 'Support' }))
    .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
