// Safe wrappers: storage can throw in private mode or when blocked.

function area(kind) {
  try {
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function readStorage(key, kind = 'local') {
  try {
    return area(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStorage(key, value, kind = 'local') {
  try {
    const s = area(kind);
    if (!s) return;
    if (value === null || value === undefined) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function readJson(key, fallback = null, kind = 'local') {
  const raw = readStorage(key, kind);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeJson(key, value, kind = 'local') {
  writeStorage(key, value === null || value === undefined ? null : JSON.stringify(value), kind);
}
