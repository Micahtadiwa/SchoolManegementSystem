import { useCallback, useState } from 'react';
import { readJson, writeJson } from '../utils/storage.js';

/** useState that is remembered in localStorage on this device. */
export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => readJson(key, initialValue));

  const set = useCallback(
    (next) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        writeJson(key, resolved);
        return resolved;
      });
    },
    [key],
  );

  return [value, set];
}
