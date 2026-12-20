// Wording for per-user subscription pricing. The rules and arithmetic live in
// @smc/shared (billing.js); the API works out every invoice.
import { formatMonths, formatMoney } from '@smc/shared';

/** "Free for 1 month, then $2.00 per user for their first month and $0.50 per user per month after." */
export function pricingSummary(plan) {
  if (!plan) return '';
  const first = formatMoney(plan.newUserPriceCents, plan.currency);
  const monthly = formatMoney(plan.monthlyUserPriceCents, plan.currency);
  const trial = plan.trialMonths > 0 ? `Free for ${formatMonths(plan.trialMonths)}, then ` : '';
  const text = `${first} per user for their first month and ${monthly} per user per month after.`;
  return trial ? `${trial}${text}` : text[0].toUpperCase() + text.slice(1);
}

/** Line items of a monthly invoice (or a billing preview). */
export function invoiceLines(inv) {
  if (!inv) return [];
  const lines = [];
  if (inv.newUserCount > 0) {
    lines.push({
      key: 'new',
      label: `${inv.newUserCount} new user${inv.newUserCount === 1 ? '' : 's'} × ${formatMoney(inv.newUserPriceCents, inv.currency)} (first month)`,
      amountCents: inv.newUserCount * inv.newUserPriceCents,
    });
  }
  if (inv.returningUserCount > 0) {
    lines.push({
      key: 'returning',
      label: `${inv.returningUserCount} returning user${inv.returningUserCount === 1 ? '' : 's'} × ${formatMoney(inv.monthlyUserPriceCents, inv.currency)}`,
      amountCents: inv.returningUserCount * inv.monthlyUserPriceCents,
    });
  }
  return lines;
}

/** One-line description, e.g. "3 new × $2.00 + 10 × $0.50", or "Free trial". */
export function invoiceSummary(sub) {
  if (!sub) return '';
  if (sub.isTrial) return 'Free trial';
  const parts = [];
  if (sub.newUserCount > 0) parts.push(`${sub.newUserCount} new × ${formatMoney(sub.newUserPriceCents, sub.currency)}`);
  if (sub.returningUserCount > 0) parts.push(`${sub.returningUserCount} × ${formatMoney(sub.monthlyUserPriceCents, sub.currency)}`);
  return parts.join(' + ');
}
