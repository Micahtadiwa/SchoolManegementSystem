import { SCHOOL_ACCESS_CODES } from '@smc/shared';

/**
 * Prisma `include` that loads what schoolAccess() needs: the school's
 * latest active subscription.
 */
export const SCHOOL_ACCESS_INCLUDE = Object.freeze({
  subscriptions: { where: { status: 'active' }, orderBy: { endDate: 'desc' }, take: 1 },
});

/** Today's date at 00:00 UTC (subscription dates are stored as plain dates). */
export function todayUtc(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Can this school's users use the school management system right now?
 * Rules:
 *   1. The platform approved the registration (approvalStatus = approved).
 *   2. The school is active (not pending, suspended or inactive).
 *   3. If the school has an active subscription, it hasn't run out.
 *      (A school with no subscription at all can only be the one migrated from
 *      the single-school install: new schools are only ever activated through
 *      a verified payment.)
 * @param {object} school School row, ideally with `subscriptions` from SCHOOL_ACCESS_INCLUDE
 * @returns {{ allowed: boolean, code: string|null, message: string|null }}
 */
export function schoolAccess(school, now = new Date()) {
  const deny = (code, message) => ({ allowed: false, code, message });

  if (!school) return deny(SCHOOL_ACCESS_CODES.NOT_ACTIVE, 'This school account was not found.');
  if (school.approvalStatus === 'rejected') {
    return deny(SCHOOL_ACCESS_CODES.REJECTED, "This school's registration was not approved. Please contact support.");
  }
  if (school.approvalStatus !== 'approved') {
    return deny(
      SCHOOL_ACCESS_CODES.PENDING_APPROVAL,
      "This school's registration is waiting for approval by the platform team.",
    );
  }
  if (school.status === 'suspended') {
    return deny(SCHOOL_ACCESS_CODES.SUSPENDED, "This school's account is suspended. Please contact support.");
  }
  if (school.status === 'inactive') {
    return deny(SCHOOL_ACCESS_CODES.INACTIVE, "This school's account is closed.");
  }
  if (school.status !== 'active') {
    return deny(SCHOOL_ACCESS_CODES.NOT_ACTIVE, "This school's account is not active yet.");
  }

  const current = school.subscriptions?.[0];
  if (current?.endDate && current.endDate < todayUtc(now)) {
    return deny(
      SCHOOL_ACCESS_CODES.SUBSCRIPTION_EXPIRED,
      "This school's subscription has expired. An administrator can renew it.",
    );
  }
  return { allowed: true, code: null, message: null };
}
