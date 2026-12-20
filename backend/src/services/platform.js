// Read-side queries and admin/plan management for the platform. These use the
// UNSCOPED Prisma client on purpose: platform admins see every school.
// Only call them from routes behind requirePlatformAuth.
import { BILLABLE_ROLES } from '@smc/shared';
import { prisma } from '../db.js';
import { hashPassword, toPublicPlatformAdmin } from '../lib/auth.js';
import { logPlatform } from '../lib/audit.js';
import { conflict, notFound } from '../lib/errors.js';
import { todayUtc } from '../lib/schoolAccess.js';

const PAYMENT_FILTERS = {
  /** Registered but nothing paid yet (no payment submitted, or all rejected). */
  unpaid: {
    subscriptions: {
      some: {
        status: 'pending_payment',
        isTrial: false, // the free trial needs no payment
        payments: { none: { status: { in: ['pending', 'verified'] } } },
      },
    },
  },
  /** Has a payment waiting for verification. */
  awaiting_verification: { subscriptionPayments: { some: { status: 'pending' } } },
  /** Has at least one verified payment. */
  paid: { subscriptionPayments: { some: { status: 'verified' } } },
};

export async function listSchools({ status, approvalStatus, payment, q, page = 1, pageSize = 25 }) {
  const where = {
    ...(status ? { status } : {}),
    ...(approvalStatus ? { approvalStatus } : {}),
    ...(payment ? PAYMENT_FILTERS[payment] : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { code: { contains: q.toLowerCase() } },
            { email: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [total, schools] = await Promise.all([
    prisma.school.count({ where }),
    prisma.school.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, code: true, name: true, type: true, email: true, phone: true,
        status: true, approvalStatus: true, approvedAt: true, suspendedAt: true, createdAt: true,
        _count: { select: { users: true, students: true } },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true, status: true, isTrial: true, amountCents: true, currency: true, startDate: true, endDate: true,
            newUserCount: true, returningUserCount: true,
            plan: { select: { code: true, name: true } },
          },
        },
        subscriptionPayments: { where: { status: 'pending' }, select: { id: true } },
      },
    }),
  ]);
  return {
    total,
    page,
    pageSize,
    schools: schools.map(({ subscriptions, subscriptionPayments, _count, ...s }) => ({
      ...s,
      userCount: _count.users,
      studentCount: _count.students,
      latestSubscription: subscriptions[0] ?? null,
      paymentsAwaitingVerification: subscriptionPayments.length,
    })),
  };
}

const ADMIN_NAME = { select: { id: true, firstName: true, lastName: true, email: true } };

export async function getSchoolDetails(id) {
  const school = await prisma.school.findUnique({
    where: { id },
    include: {
      settings: true,
      reviewedBy: ADMIN_NAME,
      // The school's administrators (never password hashes).
      users: {
        where: { role: { in: ['admin', 'principal'] } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, firstName: true, lastName: true, email: true, username: true, isActive: true, lastLoginAt: true, createdAt: true },
      },
      _count: { select: { users: true, students: true, staff: true, classes: true } },
      subscriptions: {
        orderBy: { createdAt: 'desc' },
        include: {
          plan: { select: { code: true, name: true, trialMonths: true } },
          activatedBy: ADMIN_NAME,
          payments: {
            orderBy: { createdAt: 'desc' },
            include: {
              reviewedBy: ADMIN_NAME,
              submittedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
          },
        },
      },
      platformAuditLogs: { orderBy: { createdAt: 'desc' }, take: 50, include: { admin: ADMIN_NAME } },
    },
  });
  if (!school) throw notFound('School not found');
  // Users the school pays for (every active user except parents).
  const billableUsers = await prisma.user.count({ where: { schoolId: id, isActive: true, role: { in: [...BILLABLE_ROLES] } } });
  const verifiedCents = school.subscriptions
    .flatMap((s) => s.payments)
    .filter((p) => p.status === 'verified')
    .reduce((sum, p) => sum + p.amountCents, 0);
  const { users: admins, ...rest } = school;
  return { ...rest, admins, totals: { verifiedCents, billableUsers } };
}

export async function listPayments({ status, schoolId, page = 1, pageSize = 25 }) {
  const where = { ...(status ? { status } : {}), ...(schoolId ? { schoolId } : {}) };
  const [total, payments] = await Promise.all([
    prisma.subscriptionPayment.count({ where }),
    prisma.subscriptionPayment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        school: { select: { id: true, code: true, name: true, status: true, approvalStatus: true } },
        subscription: {
          select: {
            id: true, status: true, isTrial: true, amountCents: true, currency: true,
            newUserCount: true, returningUserCount: true, plan: { select: { code: true, name: true } },
          },
        },
        reviewedBy: ADMIN_NAME,
      },
    }),
  ]);
  return { total, page, pageSize, payments };
}

export async function getStats() {
  const today = todayUtc();
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
  const [byStatus, byApproval, paymentsAwaitingVerification, revenue, students, users, expiringSoon] = await Promise.all([
    prisma.school.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.school.groupBy({ by: ['approvalStatus'], _count: { _all: true } }),
    prisma.subscriptionPayment.count({ where: { status: 'pending' } }),
    prisma.subscriptionPayment.groupBy({ by: ['currency'], where: { status: 'verified' }, _sum: { amountCents: true } }),
    prisma.student.count(),
    prisma.user.count(),
    prisma.schoolSubscription.count({ where: { status: 'active', endDate: { gte: today, lte: in30Days } } }),
  ]);
  const toMap = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r._count._all]));
  return {
    schools: {
      total: byStatus.reduce((n, r) => n + r._count._all, 0),
      byStatus: toMap(byStatus, 'status'),
      byApprovalStatus: toMap(byApproval, 'approvalStatus'),
    },
    paymentsAwaitingVerification,
    verifiedRevenue: revenue.map((r) => ({ currency: r.currency, amountCents: r._sum.amountCents ?? 0 })),
    subscriptionsExpiringIn30Days: expiringSoon,
    students,
    users,
  };
}

export async function listAuditLog({ schoolId, action, page = 1, pageSize = 50 }) {
  const where = { ...(schoolId ? { schoolId } : {}), ...(action ? { action } : {}) };
  const [total, entries] = await Promise.all([
    prisma.platformAuditLog.count({ where }),
    prisma.platformAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { admin: ADMIN_NAME, school: { select: { id: true, code: true, name: true } } },
    }),
  ]);
  return { total, page, pageSize, entries };
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

export function listPlans() {
  return prisma.subscriptionPlan.findMany({
    orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
    include: { _count: { select: { subscriptions: true } } },
  });
}

export async function createPlan(adminId, data) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.subscriptionPlan.create({ data });
    await logPlatform(tx, { adminId, action: 'plan.created', entity: 'SubscriptionPlan', entityId: plan.id, summary: `Created plan ${plan.name}` });
    return plan;
  });
}

export async function updatePlan(adminId, id, data) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.subscriptionPlan.findUnique({ where: { id } });
    if (!existing) throw notFound('Plan not found');
    const plan = await tx.subscriptionPlan.update({ where: { id }, data });
    await logPlatform(tx, {
      adminId, action: 'plan.updated', entity: 'SubscriptionPlan', entityId: id,
      summary: `Updated plan ${plan.name}`, details: { changes: data },
    });
    return plan;
  });
}

// ---------------------------------------------------------------------------
// Platform administrators
// ---------------------------------------------------------------------------

export async function listPlatformAdmins() {
  const admins = await prisma.platformAdmin.findMany({ orderBy: { createdAt: 'asc' } });
  return admins.map(toPublicPlatformAdmin);
}

export async function createPlatformAdmin(actorId, { password, ...data }) {
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const admin = await tx.platformAdmin.create({ data: { ...data, passwordHash } });
    await logPlatform(tx, {
      adminId: actorId, action: 'admin.created', entity: 'PlatformAdmin', entityId: admin.id,
      summary: `Added platform admin ${admin.email} (${admin.role})`,
    });
    return toPublicPlatformAdmin(admin);
  });
}

export async function updatePlatformAdmin(actorId, id, changes) {
  return prisma.$transaction(async (tx) => {
    const admin = await tx.platformAdmin.findUnique({ where: { id } });
    if (!admin) throw notFound('Administrator not found');
    if (id === actorId && (changes.isActive === false || (changes.role && changes.role !== admin.role))) {
      throw conflict('CANNOT_CHANGE_SELF', 'You cannot deactivate yourself or change your own role');
    }
    const losingSuper =
      admin.role === 'super_admin' && admin.isActive && (changes.isActive === false || (changes.role && changes.role !== 'super_admin'));
    if (losingSuper) {
      const others = await tx.platformAdmin.count({ where: { role: 'super_admin', isActive: true, id: { not: id } } });
      if (others === 0) throw conflict('LAST_SUPER_ADMIN', 'There must be at least one active super administrator');
    }
    const updated = await tx.platformAdmin.update({
      where: { id },
      // Deactivating or changing role ends the admin's current sessions.
      data: { ...changes, tokenVersion: { increment: 1 } },
    });
    await logPlatform(tx, {
      adminId: actorId, action: 'admin.updated', entity: 'PlatformAdmin', entityId: id,
      summary: `Updated platform admin ${updated.email}`, details: { changes },
    });
    return toPublicPlatformAdmin(updated);
  });
}
