// School registration and the platform subscription lifecycle.
//
// Pricing is per user, per month (packages/shared/src/billing.js). At
// registration the school chooses how to start (`startWithTrial`):
//
//   free trial:  register ─► School(pending/pending) + admin User
//                            + SchoolSubscription(isTrial, amount 0, pending_payment)
//                platform admin approves ─► School(approved/active) + trial active
//                (no payment needed)
//   pay now:     register ─► School(pending/pending) + admin User
//                            + first month's invoice: the admin at the new-user price
//                school admin pays, platform verifies, then approves ─► month 1 active
//
//   each later month ─► school admin asks for the next invoice (renewal):
//                 one SubscriptionSeat per billable user (every ACTIVE user
//                 except parents): a user's first billed month = new-user
//                 price ($2), later months = monthly price ($0.50).
//   school admin submits payment ─► SubscriptionPayment(pending)   (nothing is activated)
//   platform admin verifies payment ─► the month is activated once fully paid
//
// A plan with trialMonths = 0 offers no trial: every school pays its first month.
//
// Every multi-step write runs in one transaction. State changes use
// `updateMany` with the expected current state in `where`, so two admins
// acting at once can't both succeed.
import { BILLABLE_ROLES, BILLING_PERIOD_MONTHS, ROLES, subscriptionAmountCents } from '@smc/shared';
import { prisma } from '../db.js';
import { isSchoolCodeClash, nextSchoolCode } from '../lib/schoolCode.js';
import { hashPassword } from '../lib/auth.js';
import { logPlatform, logSchoolActivity } from '../lib/audit.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { todayUtc } from '../lib/schoolAccess.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Subscriptions that were really used: their seats make a user "returning". */
const ACTIVATED = ['active', 'expired'];

/** What the school and public see of a plan. */
const PLAN_PUBLIC_SELECT = {
  code: true, name: true, description: true, currency: true,
  newUserPriceCents: true, monthlyUserPriceCents: true, trialMonths: true,
};

/** Copies only the keys of a Prisma `select` object from a row. */
const pick = (row, select) => Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]));

/** Adds whole months to a UTC date, clamping to the month's last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonthsUtc(date, months) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const d = date.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, lastDay)));
}

/** Sum of verified payments towards a subscription, in cents. */
export async function verifiedTotal(tx, subscriptionId) {
  const { _sum } = await tx.subscriptionPayment.aggregate({
    where: { subscriptionId, status: 'verified' },
    _sum: { amountCents: true },
  });
  return _sum.amountCents ?? 0;
}

const planUnavailable = () =>
  badRequest('That subscription plan is not available', {
    formErrors: [],
    fieldErrors: { planCode: ['Choose an available subscription plan'] },
  });

/** The platform's standard plan: the oldest active one. */
function defaultPlan(tx) {
  return tx.subscriptionPlan.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
}

/**
 * The plan a school is billed on: the one asked for, else the plan of its
 * latest subscription (if still offered), else the standard plan.
 * `tx` must be the unscoped client or a transaction (plans are global).
 */
async function planForSchool(tx, schoolId, planCode) {
  if (planCode) {
    const plan = await tx.subscriptionPlan.findUnique({ where: { code: planCode } });
    if (!plan || !plan.isActive) throw planUnavailable();
    return plan;
  }
  const latest = schoolId
    ? await tx.schoolSubscription.findFirst({ where: { schoolId }, orderBy: { createdAt: 'desc' }, include: { plan: true } })
    : null;
  const plan = latest?.plan?.isActive ? latest.plan : await defaultPlan(tx);
  if (!plan) throw planUnavailable();
  return plan;
}

/**
 * Works out the next monthly invoice for a school from its users right now.
 * Billable = active users of every role except parent. A user is NEW (first
 * month price) unless they were on an activated subscription before.
 * Works with a transaction or the school-scoped client.
 */
export async function buildBillingQuote(db, schoolId, plan) {
  const users = await db.user.findMany({
    where: { schoolId, isActive: true, role: { in: [...BILLABLE_ROLES] } },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      subscriptionSeats: { where: { subscription: { status: { in: ACTIVATED } } }, select: { id: true }, take: 1 },
    },
  });
  const seats = users.map((u) => {
    const isNew = u.subscriptionSeats.length === 0;
    return { userId: u.id, isNew, priceCents: isNew ? plan.newUserPriceCents : plan.monthlyUserPriceCents };
  });
  const newUserCount = seats.filter((s) => s.isNew).length;
  const returningUserCount = seats.length - newUserCount;
  const prices = { newUserPriceCents: plan.newUserPriceCents, monthlyUserPriceCents: plan.monthlyUserPriceCents };
  return {
    seats,
    newUserCount,
    returningUserCount,
    ...prices,
    currency: plan.currency,
    amountCents: subscriptionAmountCents({ newUserCount, returningUserCount, ...prices }),
  };
}

/** Invoice columns for a SchoolSubscription, from a quote. */
const invoiceData = (quote) => ({
  amountCents: quote.amountCents,
  currency: quote.currency,
  newUserCount: quote.newUserCount,
  returningUserCount: quote.returningUserCount,
  newUserPriceCents: quote.newUserPriceCents,
  monthlyUserPriceCents: quote.monthlyUserPriceCents,
});

function assertSomethingToBill(quote) {
  if (quote.amountCents <= 0) {
    throw conflict('NOTHING_TO_BILL', 'There are no billable users (parents are not billed), so there is nothing to pay');
  }
}

/** Creates a pending monthly invoice and its seats. */
async function createInvoice(tx, schoolId, plan, previousSubscriptionId) {
  const quote = await buildBillingQuote(tx, schoolId, plan);
  assertSomethingToBill(quote);
  const subscription = await tx.schoolSubscription.create({
    data: { schoolId, planId: plan.id, previousSubscriptionId, ...invoiceData(quote) },
  });
  await tx.subscriptionSeat.createMany({
    data: quote.seats.map((s) => ({ ...s, schoolId, subscriptionId: subscription.id })),
  });
  return subscription;
}

const describeInvoice = (s) =>
  `${s.newUserCount} new user(s) × ${s.newUserPriceCents} + ${s.returningUserCount} returning × ${s.monthlyUserPriceCents} = ${s.amountCents} cents ${s.currency}`;

/**
 * Activates a pending subscription: the free trial (trialMonths long) or one
 * paid month. A renewal starts the day after the period it renews ends (if
 * that's still in the future), otherwise today.
 */
async function activateSubscription(tx, subscription, adminId) {
  const plan = subscription.plan ?? (await tx.subscriptionPlan.findUniqueOrThrow({ where: { id: subscription.planId } }));
  let start = todayUtc();
  if (subscription.previousSubscriptionId) {
    const prev = await tx.schoolSubscription.findUnique({ where: { id: subscription.previousSubscriptionId } });
    if (prev?.endDate && prev.endDate >= start) start = new Date(prev.endDate.getTime() + DAY_MS);
  }
  const months = subscription.isTrial ? Math.max(plan.trialMonths, 1) : BILLING_PERIOD_MONTHS;
  const end = new Date(addMonthsUtc(start, months).getTime() - DAY_MS);

  const { count } = await tx.schoolSubscription.updateMany({
    where: { id: subscription.id, status: 'pending_payment' },
    data: { status: 'active', startDate: start, endDate: end, activatedAt: new Date(), activatedById: adminId },
  });
  if (count !== 1) throw conflict('SUBSCRIPTION_NOT_PENDING', 'This subscription is no longer waiting for activation');

  await logPlatform(tx, {
    adminId,
    schoolId: subscription.schoolId,
    action: 'subscription.activated',
    entity: 'SchoolSubscription',
    entityId: subscription.id,
    summary: `${subscription.isTrial ? 'Free trial' : 'Subscription'} activated: ${plan.name}, ${start.toISOString().slice(0, 10)} to ${end.toISOString().slice(0, 10)}`,
  });
  return tx.schoolSubscription.findUnique({ where: { id: subscription.id } });
}

// ---------------------------------------------------------------------------
// Public registration
// ---------------------------------------------------------------------------

/** @param {object} input validated with schoolRegistrationSchema */
export async function registerSchool(input) {
  const plan = await planForSchool(prisma, null, input.planCode);
  const passwordHash = await hashPassword(input.adminPassword);

  // The school code is generated (first two letters of the name + next number).
  // If another registration takes the same code at the same moment, try again.
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await createRegisteredSchool(input, plan, passwordHash);
    } catch (err) {
      if (attempt < 5 && isSchoolCodeClash(err)) continue;
      throw err;
    }
  }
}

function createRegisteredSchool(input, plan, passwordHash) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.create({
      data: {
        code: await nextSchoolCode(tx, input.name),
        name: input.name,
        type: input.type,
        address: input.address,
        phone: input.phone,
        email: input.email,
        // status and approvalStatus default to pending: nothing is approved here.
        settings: { create: {} },
      },
    });
    const admin = await tx.user.create({
      data: {
        schoolId: school.id,
        email: input.adminEmail,
        username: input.adminUsername,
        passwordHash,
        firstName: input.adminFirstName,
        lastName: input.adminLastName,
        role: ROLES.ADMIN,
      },
    });
    // The school chose a free trial (it starts when the platform approves the
    // school), or to pay its first month now (just the admin so far).
    const subscription =
      input.startWithTrial && plan.trialMonths > 0
        ? await tx.schoolSubscription.create({
            data: {
              schoolId: school.id,
              planId: plan.id,
              isTrial: true,
              amountCents: 0,
              currency: plan.currency,
              newUserPriceCents: plan.newUserPriceCents,
              monthlyUserPriceCents: plan.monthlyUserPriceCents,
            },
          })
        : await createInvoice(tx, school.id, plan, null);
    await logPlatform(tx, {
      schoolId: school.id,
      action: 'school.registered',
      entity: 'School',
      entityId: school.id,
      summary: `${school.name} (${school.code}) registered on the ${plan.name} plan${subscription.isTrial ? ` with a ${plan.trialMonths}-month free trial` : ''}`,
    });
    await logSchoolActivity(tx, {
      schoolId: school.id,
      actorId: admin.id,
      action: 'school.registered',
      entity: 'School',
      entityId: school.id,
      summary: 'School registered on the platform',
    });
    return { school, admin, subscription: { ...subscription, plan: pick(plan, PLAN_PUBLIC_SELECT) } };
  });
}

export function listPublicPlans() {
  return prisma.subscriptionPlan.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'asc' },
    select: PLAN_PUBLIC_SELECT,
  });
}

// ---------------------------------------------------------------------------
// The school's own side (school admin). `db` is the school-scoped client.
// ---------------------------------------------------------------------------

export function getSchoolSubscriptions(db) {
  return db.schoolSubscription.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      plan: { select: { code: true, name: true, trialMonths: true } },
      payments: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, amountCents: true, currency: true, method: true, reference: true, paidAt: true,
          proofUrl: true, note: true, status: true, reviewedAt: true, rejectionReason: true, createdAt: true,
        },
      },
    },
  });
}

/**
 * What the school's NEXT monthly invoice would be if it were made now, so the
 * admin sees the price before asking for it. Null if no plan is on offer.
 * @param {object} db school-scoped client
 */
export async function getBillingPreview(db, schoolId) {
  let plan;
  try {
    plan = await planForSchool(prisma, schoolId, null);
  } catch {
    return null;
  }
  const [quote, freeParentCount] = await Promise.all([
    buildBillingQuote(db, schoolId, plan),
    db.user.count({ where: { isActive: true, role: ROLES.PARENT } }),
  ]);
  const { seats: _seats, ...totals } = quote;
  return { plan: pick(plan, PLAN_PUBLIC_SELECT), ...totals, freeParentCount };
}

/**
 * A school admin reports a payment to the platform. It stays `pending` until a
 * platform admin verifies it; submitting never activates anything.
 * @param {{ schoolId: string, userId: string }} ctx from the authenticated request
 * @param {object} input validated with subscriptionPaymentSchema
 */
export async function submitSubscriptionPayment({ schoolId, userId }, input) {
  return prisma.$transaction(async (tx) => {
    // Always filtered by the caller's own schoolId: a subscription id from another school is "not found".
    const subscription = await tx.schoolSubscription.findFirst({
      where: input.subscriptionId
        ? { id: input.subscriptionId, schoolId }
        : { schoolId, status: 'pending_payment', isTrial: false },
      orderBy: { createdAt: 'desc' },
    });
    if (!subscription) throw notFound('No subscription is waiting for payment');
    if (subscription.isTrial || subscription.amountCents === 0) {
      throw conflict('NOTHING_TO_PAY', 'The free trial needs no payment');
    }
    if (subscription.status !== 'pending_payment') {
      throw conflict('SUBSCRIPTION_NOT_AWAITING_PAYMENT', 'This subscription is not waiting for payment');
    }

    // Deliberately platform-wide: one bank / mobile-money reference can't be claimed twice.
    const duplicate = await tx.subscriptionPayment.findFirst({
      where: { method: input.method, reference: input.reference, status: { not: 'rejected' } },
      select: { id: true },
    });
    if (duplicate) {
      throw conflict('DUPLICATE_PAYMENT_REFERENCE', 'A payment with this reference has already been submitted', {
        formErrors: [],
        fieldErrors: { reference: ['This reference has already been submitted'] },
      });
    }

    const payment = await tx.subscriptionPayment.create({
      data: {
        schoolId,
        subscriptionId: subscription.id,
        amountCents: input.amountCents,
        currency: subscription.currency,
        method: input.method,
        reference: input.reference,
        paidAt: new Date(`${input.paidAt}T00:00:00Z`),
        proofUrl: input.proofUrl,
        note: input.note,
        submittedById: userId,
      },
    });
    await logPlatform(tx, {
      schoolId,
      action: 'payment.submitted',
      entity: 'SubscriptionPayment',
      entityId: payment.id,
      summary: `Payment of ${input.amountCents} cents ${subscription.currency} submitted (ref ${input.reference})`,
    });
    await logSchoolActivity(tx, {
      schoolId,
      actorId: userId,
      action: 'subscription_payment.submitted',
      entity: 'SubscriptionPayment',
      entityId: payment.id,
      summary: `Subscription payment submitted (ref ${input.reference})`,
    });
    return payment;
  });
}

const RENEWAL_INCLUDE = { plan: { select: { code: true, name: true, trialMonths: true } } };

/**
 * An approved school asks for its next month. The invoice is worked out from
 * the school's billable users now. If an invoice is already waiting and no
 * payment has been submitted for it yet, it is worked out again instead (e.g.
 * after adding users); once a payment is submitted its amount is fixed.
 * @returns {Promise<{ subscription: object, created: boolean }>}
 */
export async function requestRenewal({ schoolId, userId }, { planCode }) {
  return prisma.$transaction(async (tx) => {
    // Writing the school row first locks it until this transaction ends, so two
    // requests at the same moment (e.g. a double click) run one after the other
    // and the second sees the first one's invoice instead of creating another.
    await tx.school.update({ where: { id: schoolId }, data: { updatedAt: new Date() } });
    const school = await tx.school.findUniqueOrThrow({ where: { id: schoolId } });
    if (school.approvalStatus !== 'approved') {
      throw conflict('SCHOOL_NOT_APPROVED', 'The school must be approved before it can renew');
    }

    const pending = await tx.schoolSubscription.findFirst({
      where: { schoolId, status: 'pending_payment' },
      include: { payments: { where: { status: { in: ['pending', 'verified'] } }, select: { id: true } } },
    });
    if (pending && (pending.isTrial || pending.payments.length > 0)) {
      throw conflict(
        'RENEWAL_ALREADY_PENDING',
        'An invoice is already waiting for payment, and a payment has been submitted for it',
      );
    }

    const plan = await planForSchool(tx, schoolId, planCode);

    if (pending) {
      const quote = await buildBillingQuote(tx, schoolId, plan);
      assertSomethingToBill(quote);
      await tx.subscriptionSeat.deleteMany({ where: { schoolId, subscriptionId: pending.id } });
      const { count } = await tx.schoolSubscription.updateMany({
        where: { id: pending.id, status: 'pending_payment' },
        data: { planId: plan.id, ...invoiceData(quote) },
      });
      if (count !== 1) throw conflict('SUBSCRIPTION_NOT_PENDING', 'This invoice is no longer waiting for payment');
      await tx.subscriptionSeat.createMany({
        data: quote.seats.map((s) => ({ ...s, schoolId, subscriptionId: pending.id })),
      });
      const subscription = await tx.schoolSubscription.findUnique({ where: { id: pending.id }, include: RENEWAL_INCLUDE });
      await logPlatform(tx, {
        schoolId,
        action: 'subscription.invoice_updated',
        entity: 'SchoolSubscription',
        entityId: pending.id,
        summary: `Invoice recalculated: ${describeInvoice(subscription)}`,
      });
      await logSchoolActivity(tx, {
        schoolId,
        actorId: userId,
        action: 'subscription.invoice_updated',
        entity: 'SchoolSubscription',
        entityId: pending.id,
        summary: 'Subscription invoice recalculated',
      });
      return { subscription, created: false };
    }

    const latest = await tx.schoolSubscription.findFirst({
      where: { schoolId, status: { in: ACTIVATED } },
      orderBy: { endDate: 'desc' },
    });
    const created = await createInvoice(tx, schoolId, plan, latest?.id ?? null);
    const subscription = await tx.schoolSubscription.findUnique({ where: { id: created.id }, include: RENEWAL_INCLUDE });
    await logPlatform(tx, {
      schoolId,
      action: 'subscription.renewal_requested',
      entity: 'SchoolSubscription',
      entityId: subscription.id,
      summary: `Monthly invoice requested on the ${plan.name} plan: ${describeInvoice(subscription)}`,
    });
    await logSchoolActivity(tx, {
      schoolId,
      actorId: userId,
      action: 'subscription.renewal_requested',
      entity: 'SchoolSubscription',
      entityId: subscription.id,
      summary: `Monthly subscription invoice requested (${plan.name})`,
    });
    return { subscription, created: true };
  });
}

// ---------------------------------------------------------------------------
// Platform side (platform admins only)
// ---------------------------------------------------------------------------

export async function verifyPayment(adminId, paymentId) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({
      where: { id: paymentId },
      include: { school: true, subscription: { include: { plan: true } } },
    });
    if (!payment) throw notFound('Payment not found');

    const { count } = await tx.subscriptionPayment.updateMany({
      where: { id: paymentId, status: 'pending' },
      data: { status: 'verified', reviewedById: adminId, reviewedAt: new Date() },
    });
    if (count !== 1) throw conflict('PAYMENT_ALREADY_REVIEWED', 'This payment has already been reviewed');

    await logPlatform(tx, {
      adminId,
      schoolId: payment.schoolId,
      action: 'payment.verified',
      entity: 'SubscriptionPayment',
      entityId: payment.id,
      summary: `Verified payment of ${payment.amountCents} cents ${payment.currency} (ref ${payment.reference}) from ${payment.school.name}`,
    });

    // A renewal for an already-approved school is activated once it is fully paid.
    // A NEW school is not: it still needs the explicit approval step.
    const sub = payment.subscription;
    if (payment.school.approvalStatus === 'approved' && sub.status === 'pending_payment') {
      if ((await verifiedTotal(tx, sub.id)) >= sub.amountCents) await activateSubscription(tx, sub, adminId);
    }
    return tx.subscriptionPayment.findUnique({ where: { id: paymentId } });
  });
}

export async function rejectPayment(adminId, paymentId, reason) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({ where: { id: paymentId }, include: { school: true } });
    if (!payment) throw notFound('Payment not found');
    const { count } = await tx.subscriptionPayment.updateMany({
      where: { id: paymentId, status: 'pending' },
      data: { status: 'rejected', reviewedById: adminId, reviewedAt: new Date(), rejectionReason: reason },
    });
    if (count !== 1) throw conflict('PAYMENT_ALREADY_REVIEWED', 'This payment has already been reviewed');
    await logPlatform(tx, {
      adminId,
      schoolId: payment.schoolId,
      action: 'payment.rejected',
      entity: 'SubscriptionPayment',
      entityId: payment.id,
      summary: `Rejected payment ref ${payment.reference} from ${payment.school.name}: ${reason}`,
    });
    return tx.subscriptionPayment.findUnique({ where: { id: paymentId } });
  });
}

/**
 * Approves a pending registration and starts its free trial. A plan without a
 * trial bills the first month at registration: that must be verified in full first.
 */
export async function approveSchool(adminId, schoolId) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({ where: { id: schoolId } });
    if (!school) throw notFound('School not found');
    if (school.approvalStatus !== 'pending') {
      throw conflict('SCHOOL_ALREADY_REVIEWED', `This school's registration is already ${school.approvalStatus}`);
    }

    const subscription = await tx.schoolSubscription.findFirst({
      where: { schoolId, status: 'pending_payment' },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
    if (!subscription) throw conflict('NO_PENDING_SUBSCRIPTION', 'This school has no subscription waiting for activation');

    const verifiedCents = await verifiedTotal(tx, subscription.id);
    if (verifiedCents < subscription.amountCents) {
      throw conflict('PAYMENT_NOT_VERIFIED', 'The registration payment has not been verified in full yet', {
        amountDueCents: subscription.amountCents,
        verifiedCents,
      });
    }

    const { count } = await tx.school.updateMany({
      where: { id: schoolId, approvalStatus: 'pending' },
      data: { approvalStatus: 'approved', status: 'active', approvedAt: new Date(), reviewedById: adminId },
    });
    if (count !== 1) throw conflict('SCHOOL_ALREADY_REVIEWED', "This school's registration was already reviewed");

    await activateSubscription(tx, subscription, adminId);
    await logPlatform(tx, {
      adminId,
      schoolId,
      action: 'school.approved',
      entity: 'School',
      entityId: schoolId,
      summary: `Approved and activated ${school.name} (${school.code})`,
    });
    return tx.school.findUnique({ where: { id: schoolId } });
  });
}

export async function rejectSchool(adminId, schoolId, reason) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({ where: { id: schoolId } });
    if (!school) throw notFound('School not found');
    const { count } = await tx.school.updateMany({
      where: { id: schoolId, approvalStatus: 'pending' },
      data: {
        approvalStatus: 'rejected',
        status: 'inactive',
        rejectedAt: new Date(),
        rejectionReason: reason,
        reviewedById: adminId,
      },
    });
    if (count !== 1) throw conflict('SCHOOL_ALREADY_REVIEWED', `This school's registration is already ${school.approvalStatus}`);
    await tx.schoolSubscription.updateMany({
      where: { schoolId, status: 'pending_payment' },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });
    await logPlatform(tx, {
      adminId,
      schoolId,
      action: 'school.rejected',
      entity: 'School',
      entityId: schoolId,
      summary: `Rejected ${school.name} (${school.code}): ${reason}`,
    });
    return tx.school.findUnique({ where: { id: schoolId } });
  });
}

export async function suspendSchool(adminId, schoolId, reason) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({ where: { id: schoolId } });
    if (!school) throw notFound('School not found');
    const { count } = await tx.school.updateMany({
      where: { id: schoolId, status: 'active' },
      data: { status: 'suspended', suspendedAt: new Date(), suspensionReason: reason },
    });
    if (count !== 1) throw conflict('SCHOOL_NOT_ACTIVE', `Only an active school can be suspended (this one is ${school.status})`);
    await logPlatform(tx, {
      adminId,
      schoolId,
      action: 'school.suspended',
      entity: 'School',
      entityId: schoolId,
      summary: `Suspended ${school.name} (${school.code}): ${reason}`,
    });
    return tx.school.findUnique({ where: { id: schoolId } });
  });
}

export async function reactivateSchool(adminId, schoolId) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.findUnique({ where: { id: schoolId } });
    if (!school) throw notFound('School not found');
    const { count } = await tx.school.updateMany({
      where: { id: schoolId, status: 'suspended', approvalStatus: 'approved' },
      data: { status: 'active', suspendedAt: null, suspensionReason: null },
    });
    if (count !== 1) throw conflict('SCHOOL_NOT_SUSPENDED', `Only a suspended, approved school can be reactivated (this one is ${school.status})`);
    await logPlatform(tx, {
      adminId,
      schoolId,
      action: 'school.reactivated',
      entity: 'School',
      entityId: schoolId,
      summary: `Reactivated ${school.name} (${school.code})`,
    });
    return tx.school.findUnique({ where: { id: schoolId } });
  });
}
