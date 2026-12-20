// The super admin's private overview of the whole platform. Uses the UNSCOPED
// Prisma client on purpose (every school). Only call it from routes behind
// requireHiddenSuperAdmin.
//
// Everything is fetched in ONE request with the queries run in parallel: the
// link to the database is slow, so round trips matter more than query count.
import { BILLABLE_ROLES, ROLES } from '@smc/shared';
import { prisma } from '../db.js';
import { todayUtc } from '../lib/schoolAccess.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Months shown in the revenue / growth chart, including the current one. */
const TREND_MONTHS = 6;

const SCHOOL_REF = { select: { id: true, code: true, name: true } };

/** "2026-12" for a date (UTC). */
const monthKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/** Sums rows of { currency, amountCents } per currency, largest first. */
function sumByCurrency(rows) {
  const totals = new Map();
  for (const r of rows) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.amountCents);
  return [...totals].map(([currency, amountCents]) => ({ currency, amountCents })).sort((a, b) => b.amountCents - a.amountCents);
}

export async function getSuperAdminOverview() {
  const today = todayUtc();
  const in14Days = new Date(today.getTime() + 14 * DAY_MS);
  const trendStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (TREND_MONTHS - 1), 1));
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

  const [
    byStatus, byApproval, usersByRole, students,
    revenueAllTime, recentVerified, runningSubs,
    pendingPayments, pendingApprovals, expiringSoon,
    newSchools, topSchoolCounts, admins, activity, pendingPaymentCount,
  ] = await Promise.all([
    prisma.school.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.school.groupBy({ by: ['approvalStatus'], _count: { _all: true } }),
    prisma.user.groupBy({ by: ['role'], where: { isActive: true }, _count: { _all: true } }),
    prisma.student.count(),
    prisma.subscriptionPayment.groupBy({ by: ['currency'], where: { status: 'verified' }, _sum: { amountCents: true } }),
    // Verified payments in the chart window, by the month they were verified.
    prisma.subscriptionPayment.findMany({
      where: { status: 'verified', reviewedAt: { gte: trendStart } },
      select: { amountCents: true, currency: true, reviewedAt: true },
    }),
    // Subscriptions running today (paid months and free trials).
    prisma.schoolSubscription.findMany({
      where: { status: 'active', startDate: { lte: today }, endDate: { gte: today } },
      select: { isTrial: true, amountCents: true, currency: true },
    }),
    prisma.subscriptionPayment.findMany({
      where: { status: 'pending' },
      orderBy: { createdAt: 'asc' },
      take: 8,
      select: { id: true, amountCents: true, currency: true, method: true, reference: true, createdAt: true, school: SCHOOL_REF },
    }),
    prisma.school.findMany({
      where: { approvalStatus: 'pending' },
      orderBy: { createdAt: 'asc' },
      take: 8,
      select: {
        id: true, code: true, name: true, createdAt: true,
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1, select: { isTrial: true, amountCents: true, currency: true } },
      },
    }),
    prisma.schoolSubscription.findMany({
      where: { status: 'active', endDate: { gte: today, lte: in14Days } },
      orderBy: { endDate: 'asc' },
      take: 8,
      select: { id: true, isTrial: true, endDate: true, school: SCHOOL_REF },
    }),
    prisma.school.findMany({ where: { createdAt: { gte: trendStart } }, select: { createdAt: true } }),
    // Largest schools by the users they pay for.
    prisma.user.groupBy({
      by: ['schoolId'],
      where: { isActive: true, role: { in: [...BILLABLE_ROLES] } },
      _count: { _all: true },
      orderBy: { _count: { schoolId: 'desc' } },
      take: 5,
    }),
    prisma.platformAdmin.findMany({
      orderBy: { createdAt: 'asc' },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, isActive: true, lastLoginAt: true },
    }),
    prisma.platformAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 12,
      select: {
        id: true, action: true, summary: true, createdAt: true,
        admin: { select: { firstName: true, lastName: true } },
        school: SCHOOL_REF,
      },
    }),
    prisma.subscriptionPayment.count({ where: { status: 'pending' } }),
  ]);

  const topSchoolRows = topSchoolCounts.length
    ? await prisma.school.findMany({
        where: { id: { in: topSchoolCounts.map((r) => r.schoolId) } },
        select: { id: true, code: true, name: true, status: true },
      })
    : [];
  const schoolById = new Map(topSchoolRows.map((s) => [s.id, s]));

  const countMap = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r._count._all]));
  const roleCounts = countMap(usersByRole, 'role');
  const billableUsers = BILLABLE_ROLES.reduce((n, role) => n + (roleCounts[role] ?? 0), 0);

  // One entry per month in the window, oldest first, even when nothing happened.
  const months = Array.from({ length: TREND_MONTHS }, (_, i) =>
    monthKey(new Date(Date.UTC(trendStart.getUTCFullYear(), trendStart.getUTCMonth() + i, 1))));
  const trend = months.map((month) => ({
    month,
    revenue: sumByCurrency(recentVerified.filter((p) => monthKey(p.reviewedAt) === month)),
    newSchools: newSchools.filter((s) => monthKey(s.createdAt) === month).length,
  }));

  const paidRunning = runningSubs.filter((s) => !s.isTrial);

  return {
    generatedAt: new Date(),
    schools: {
      total: byStatus.reduce((n, r) => n + r._count._all, 0),
      byStatus: countMap(byStatus, 'status'),
      byApprovalStatus: countMap(byApproval, 'approvalStatus'),
    },
    users: {
      byRole: roleCounts,
      billable: billableUsers,
      freeParents: roleCounts[ROLES.PARENT] ?? 0,
    },
    students,
    revenue: {
      allTime: revenueAllTime
        .map((r) => ({ currency: r.currency, amountCents: r._sum.amountCents ?? 0 }))
        .sort((a, b) => b.amountCents - a.amountCents),
      thisMonth: sumByCurrency(recentVerified.filter((p) => p.reviewedAt >= monthStart)),
      /** What the paid months running today are worth (one month each). */
      runningMonthly: sumByCurrency(paidRunning),
    },
    subscriptions: { paidRunning: paidRunning.length, trialsRunning: runningSubs.length - paidRunning.length },
    trend,
    attention: {
      pendingPaymentCount,
      pendingPayments,
      pendingApprovals: pendingApprovals.map(({ subscriptions, ...s }) => ({ ...s, start: subscriptions[0] ?? null })),
      expiringSoon,
    },
    topSchools: topSchoolCounts
      .map((r) => ({ ...schoolById.get(r.schoolId), billableUsers: r._count._all }))
      .filter((s) => s.id),
    admins,
    activity,
  };
}
