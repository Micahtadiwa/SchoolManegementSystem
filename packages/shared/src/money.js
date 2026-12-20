// Money is always stored and sent as whole cents (integers).

/** Format integer cents for display, e.g. formatMoney(123456, 'USD') -> "$1,234.56". */
export function formatMoney(cents, currency = 'USD', locale) {
  if (!Number.isInteger(cents)) throw new TypeError('cents must be an integer');
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
  } catch {
    // Unknown currency code: fall back to a plain format.
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

/**
 * Parse a user-entered amount ("1,234.5", "12") into integer cents without float maths.
 * Returns null when the input is not a valid amount.
 */
export function toCents(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    input = input.toFixed(2);
  }
  if (typeof input !== 'string') return null;
  const cleaned = input.replace(/[\s,]/g, '');
  const match = /^(-)?(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const [, sign, whole, frac = ''] = match;
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return sign ? -cents : cents;
}
