// Platform subscription pricing: per user, per month.
//
//   * At registration the school CHOOSES how to start:
//       - a free trial of the plan's `trialMonths` (default 1 month), which
//         starts when the platform approves the school; or
//       - paying its first month straight away (billed at registration and
//         verified before the platform approves it).
//   * After that the school pays one month at a time. Every BILLABLE user
//     (every active user except parents) costs:
//       - newUserPriceCents     (default $2.00) in the first month they are billed,
//       - monthlyUserPriceCents (default $0.50) in every month after that.
//   * Users added later are billed the first-month price on the next invoice,
//     then the monthly price. Deactivated users are left off the next invoice.
//
// The API decides who is new (backend/src/services/subscriptions.js); these
// helpers only hold the rules and the arithmetic, so web and mobile show the
// same numbers the API charges. Money is whole cents.
import { ALL_ROLES, ROLES } from './roles.js';

/** Length of one paid subscription period. */
export const BILLING_PERIOD_MONTHS = 1;

/** Starting prices for a new plan (the platform can change them per plan). */
export const DEFAULT_PRICING = Object.freeze({
  newUserPriceCents: 200,
  monthlyUserPriceCents: 50,
  trialMonths: 1,
});

/** Longest free trial a plan may offer. */
export const MAX_TRIAL_MONTHS = 12;

/** Roles that are counted (and paid for). Parents are free. */
export const BILLABLE_ROLES = Object.freeze(ALL_ROLES.filter((r) => r !== ROLES.PARENT));

export function isBillableRole(role) {
  return BILLABLE_ROLES.includes(role);
}

/**
 * Amount due for one month, in cents.
 * @param {{ newUserCount: number, returningUserCount: number, newUserPriceCents: number, monthlyUserPriceCents: number }} q
 */
export function subscriptionAmountCents({ newUserCount, returningUserCount, newUserPriceCents, monthlyUserPriceCents }) {
  for (const n of [newUserCount, returningUserCount, newUserPriceCents, monthlyUserPriceCents]) {
    if (!Number.isInteger(n) || n < 0) throw new TypeError('counts and prices must be whole, non-negative numbers');
  }
  return newUserCount * newUserPriceCents + returningUserCount * monthlyUserPriceCents;
}

/** "1 month", "3 months" */
export function formatMonths(n) {
  return `${n} month${n === 1 ? '' : 's'}`;
}
