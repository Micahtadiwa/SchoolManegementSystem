import { Router } from 'express';
import { z } from 'zod';
import {
  APPROVAL_STATUSES,
  changePasswordSchema,
  PAYMENT_VERIFICATION_STATUSES,
  PLATFORM_ROLES,
  SCHOOL_STATUSES,
  platformAdminCreateSchema,
  platformAdminUpdateSchema,
  platformLoginSchema,
  reasonSchema,
  subscriptionPlanSchema,
  subscriptionPlanUpdateSchema,
} from '@smc/shared';
import { prisma } from '../db.js';
import { hashPassword, signPlatformToken, toPublicPlatformAdmin, verifyPassword } from '../lib/auth.js';
import { HttpError, badRequest } from '../lib/errors.js';
import { logPlatform } from '../lib/audit.js';
import { requirePlatformAuth, requirePlatformRole } from '../middleware/platformAuth.js';
import {
  createPlan, createPlatformAdmin, getSchoolDetails, getStats, listAuditLog, listPayments,
  listPlans, listPlatformAdmins, listSchools, updatePlan, updatePlatformAdmin,
} from '../services/platform.js';
import {
  approveSchool, reactivateSchool, rejectPayment, rejectSchool, suspendSchool, verifyPayment,
} from '../services/subscriptions.js';

/**
 * Platform administration (/api/platform). Separate sign-in and token audience
 * from school users; every route except login needs requirePlatformAuth.
 */
export const platformRouter = Router();

const SUPER = PLATFORM_ROLES.SUPER_ADMIN;

let dummyHash;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));

platformRouter.post('/auth/login', async (req, res) => {
  const { email, password } = platformLoginSchema.parse(req.body);
  const admin = await prisma.platformAdmin.findUnique({ where: { email } });
  const ok = await verifyPassword(password, admin?.passwordHash ?? (await getDummyHash()));
  if (!admin || !ok || !admin.isActive) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');

  const updated = await prisma.platformAdmin.update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } });
  await logPlatform(prisma, { adminId: admin.id, action: 'admin.signed_in', entity: 'PlatformAdmin', entityId: admin.id, summary: `${admin.email} signed in` });
  res.json({ token: signPlatformToken(updated), admin: toPublicPlatformAdmin(updated) });
});

platformRouter.use(requirePlatformAuth);

platformRouter.get('/auth/me', (req, res) => {
  res.json({ admin: toPublicPlatformAdmin(req.platformAdmin) });
});

platformRouter.post('/auth/change-password', async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  if (!(await verifyPassword(currentPassword, req.platformAdmin.passwordHash))) {
    // 400, not 401: the session is still valid.
    throw badRequest('Current password is incorrect', {
      formErrors: [],
      fieldErrors: { currentPassword: ['Current password is incorrect'] },
    });
  }
  const updated = await prisma.platformAdmin.update({
    where: { id: req.platformAdmin.id },
    data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } },
  });
  res.json({ token: signPlatformToken(updated) });
});

// --- query-string parsing -------------------------------------------------
const paging = {
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(25),
};
const id = z.string().trim().min(1).max(30);
const idParam = (req) => id.parse(req.params.id);

const schoolListQuery = z.object({
  status: z.enum(SCHOOL_STATUSES).optional(),
  approvalStatus: z.enum(APPROVAL_STATUSES).optional(),
  payment: z.enum(['unpaid', 'awaiting_verification', 'paid']).optional(),
  q: z.string().trim().max(100).optional(),
  ...paging,
});
const paymentListQuery = z.object({
  status: z.enum(PAYMENT_VERIFICATION_STATUSES).optional(),
  schoolId: id.optional(),
  ...paging,
});
const auditQuery = z.object({ schoolId: id.optional(), action: z.string().trim().max(50).optional(), ...paging });

// --- dashboard --------------------------------------------------------------
platformRouter.get('/stats', async (_req, res) => {
  res.json(await getStats());
});

platformRouter.get('/audit-log', async (req, res) => {
  res.json(await listAuditLog(auditQuery.parse(req.query)));
});

// --- schools ----------------------------------------------------------------
platformRouter.get('/schools', async (req, res) => {
  res.json(await listSchools(schoolListQuery.parse(req.query)));
});

platformRouter.get('/schools/:id', async (req, res) => {
  res.json({ school: await getSchoolDetails(idParam(req)) });
});

platformRouter.post('/schools/:id/approve', async (req, res) => {
  res.json({ school: await approveSchool(req.platformAdmin.id, idParam(req)) });
});

platformRouter.post('/schools/:id/reject', async (req, res) => {
  const { reason } = reasonSchema.parse(req.body);
  res.json({ school: await rejectSchool(req.platformAdmin.id, idParam(req), reason) });
});

platformRouter.post('/schools/:id/suspend', async (req, res) => {
  const { reason } = reasonSchema.parse(req.body);
  res.json({ school: await suspendSchool(req.platformAdmin.id, idParam(req), reason) });
});

platformRouter.post('/schools/:id/reactivate', async (req, res) => {
  res.json({ school: await reactivateSchool(req.platformAdmin.id, idParam(req)) });
});

// --- subscription payments --------------------------------------------------
platformRouter.get('/payments', async (req, res) => {
  res.json(await listPayments(paymentListQuery.parse(req.query)));
});

platformRouter.post('/payments/:id/verify', async (req, res) => {
  res.json({ payment: await verifyPayment(req.platformAdmin.id, idParam(req)) });
});

platformRouter.post('/payments/:id/reject', async (req, res) => {
  const { reason } = reasonSchema.parse(req.body);
  res.json({ payment: await rejectPayment(req.platformAdmin.id, idParam(req), reason) });
});

// --- plans (super admin edits) ----------------------------------------------
platformRouter.get('/plans', async (_req, res) => {
  res.json({ plans: await listPlans() });
});

platformRouter.post('/plans', requirePlatformRole(SUPER), async (req, res) => {
  res.status(201).json({ plan: await createPlan(req.platformAdmin.id, subscriptionPlanSchema.parse(req.body)) });
});

platformRouter.patch('/plans/:id', requirePlatformRole(SUPER), async (req, res) => {
  res.json({ plan: await updatePlan(req.platformAdmin.id, idParam(req), subscriptionPlanUpdateSchema.parse(req.body)) });
});

// --- platform administrators (super admin only) -----------------------------
platformRouter.get('/admins', requirePlatformRole(SUPER), async (_req, res) => {
  res.json({ admins: await listPlatformAdmins() });
});

platformRouter.post('/admins', requirePlatformRole(SUPER), async (req, res) => {
  res.status(201).json({ admin: await createPlatformAdmin(req.platformAdmin.id, platformAdminCreateSchema.parse(req.body)) });
});

platformRouter.patch('/admins/:id', requirePlatformRole(SUPER), async (req, res) => {
  res.json({ admin: await updatePlatformAdmin(req.platformAdmin.id, idParam(req), platformAdminUpdateSchema.parse(req.body)) });
});
