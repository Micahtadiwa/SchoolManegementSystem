import { useEffect, useState } from 'react';
import { brandingService } from '../services/brandingService.js';
import { useDebouncedValue } from './useDebouncedValue.js';

const cachedFor = (code) => {
  const c = brandingService.getCached();
  return code && c?.code === code ? c : null;
};

/**
 * The branding of the school whose code is typed on the sign-in page (or
 * null). Shows this device's cached copy at once when the code matches, then
 * the fresh copy from the public API.
 * @param {string} code lower-case school code
 */
export function usePublicBranding(code) {
  const debounced = useDebouncedValue(code, 400);
  const [branding, setBranding] = useState(() => cachedFor(code));

  useEffect(() => {
    if (!debounced || debounced.length < 3) {
      setBranding(null);
      return undefined;
    }
    let cancelled = false;
    const cached = cachedFor(debounced);
    if (cached) setBranding(cached);
    brandingService.getPublic(debounced).then(
      (b) => {
        if (cancelled) return;
        setBranding(b);
        if (cached) brandingService.cache(b); // keep this device's copy current
      },
      (err) => {
        if (cancelled) return;
        // Unknown code: no branding. Network trouble: keep the cached copy.
        setBranding(err?.status === 404 ? null : cached);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  // While a different code is being typed, drop the previous school's look at once.
  return branding?.code === code ? branding : null;
}
