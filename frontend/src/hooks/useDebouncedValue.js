import { useEffect, useState } from 'react';

/** `value`, but only after it has stopped changing for `ms` milliseconds (for search boxes). */
export function useDebouncedValue(value, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}
