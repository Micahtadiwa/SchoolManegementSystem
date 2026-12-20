/** Joins class names, skipping falsy values: cx('a', cond && 'b') */
export function cx(...names) {
  return names.filter(Boolean).join(' ');
}
