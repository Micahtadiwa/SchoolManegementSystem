// Loads a branding font from Google Fonts the first time it is needed.
// Inter is already loaded by index.html.
import { getFont } from '@smc/shared';

const loaded = new Set(['inter']);

export function loadFont(key) {
  const font = getFont(key);
  if (!font.google || loaded.has(font.key) || typeof document === 'undefined') return;
  loaded.add(font.key);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
  link.dataset.brandFont = font.key;
  document.head.appendChild(link);
}
