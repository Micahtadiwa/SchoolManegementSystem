// Labels and badge tones for the platform's status values. The values
// themselves come from @smc/shared (tenancy.js) and the API.

const t = (label, tone) => ({ label, tone });

export const SCHOOL_STATUS = {
  pending: t('Pending', 'accent'),
  active: t('Active', 'success'),
  suspended: t('Suspended', 'error'),
  inactive: t('Inactive', 'neutral'),
};

export const APPROVAL_STATUS = {
  pending: t('Awaiting approval', 'accent'),
  approved: t('Approved', 'success'),
  rejected: t('Rejected', 'error'),
};

export const SUBSCRIPTION_STATUS = {
  pending_payment: t('Awaiting payment', 'accent'),
  /** A free trial waiting for the school's approval (nothing to pay). */
  trial_pending: t('Trial after approval', 'accent'),
  /** A running free trial. */
  trial: t('Free trial', 'success'),
  active: t('Active', 'success'),
  expired: t('Expired', 'error'),
  cancelled: t('Cancelled', 'neutral'),
};

export const PAYMENT_STATUS = {
  pending: t('Awaiting verification', 'accent'),
  verified: t('Verified', 'success'),
  rejected: t('Rejected', 'error'),
};

export const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  mobile_money: 'Mobile money',
  card: 'Card',
  cheque: 'Cheque',
  other: 'Other',
};

export const PLATFORM_PAYMENT_FILTERS = {
  unpaid: 'Not paid yet',
  awaiting_verification: 'Payment awaiting verification',
  paid: 'Payment verified',
};

/**
 * A subscription's effective status (a key of SUBSCRIPTION_STATUS). The API
 * does not flip 'active' to 'expired' by itself yet: an active subscription
 * whose end date has passed is treated as expired (and the school is blocked
 * with SUBSCRIPTION_EXPIRED). Free trials show as 'trial' / 'trial_pending'.
 */
export function effectiveSubscriptionStatus(sub, now = new Date()) {
  if (!sub) return null;
  if (sub.status === 'active' && sub.endDate) {
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (new Date(sub.endDate) < today) return 'expired';
  }
  if (sub.isTrial && sub.status === 'active') return 'trial';
  if (sub.isTrial && sub.status === 'pending_payment') return 'trial_pending';
  return sub.status;
}

/** Running (not ended): a paid month or the free trial. */
export const isRunning = (status) => status === 'active' || status === 'trial';

/** Days until the subscription ends (negative once it has ended), or null. */
export function daysLeft(sub, now = new Date()) {
  if (!sub?.endDate) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((new Date(sub.endDate).getTime() - today) / 86400000);
}

export const STUDENT_STATUS = {
  active: t('Active', 'success'),
  suspended: t('Suspended', 'error'),
  graduated: t('Graduated', 'primary'),
  transferred: t('Transferred out', 'neutral'),
  left: t('Left', 'neutral'),
  withdrawn: t('Withdrawn', 'accent'),
};

export const STAFF_STATUS = {
  active: t('Active', 'success'),
  on_leave: t('On leave', 'accent'),
  suspended: t('Suspended', 'error'),
  left: t('Left', 'neutral'),
};
