import { Router } from 'express';
import { ROLES, renewalSchema, subscriptionPaymentSchema } from '@smc/shared';
import { toPublicSchool } from '../lib/auth.js';
import { requireRole, requireSchoolAccount } from '../middleware/auth.js';
import {
  getBillingPreview, getSchoolSubscriptions, requestRenewal, submitSubscriptionPayment,
} from '../services/subscriptions.js';

/**
 * The school admin's view of their school's PLATFORM account: registration
 * status, subscriptions and payments to the platform. Works while the school
 * is pending, suspended or expired (that's when it's needed), but only for
 * the school's own records and only for school admins.
 */
export const schoolAccountRouter = Router();

schoolAccountRouter.use(requireSchoolAccount, requireRole(ROLES.ADMIN));

schoolAccountRouter.get('/', async (req, res) => {
  const s = req.school;
  const [subscriptions, billing] = await Promise.all([
    getSchoolSubscriptions(req.db),
    getBillingPreview(req.db, req.schoolId),
  ]);
  res.json({
    school: {
      ...toPublicSchool(s),
      address: s.address,
      phone: s.phone,
      email: s.email,
      approvedAt: s.approvedAt,
      rejectedAt: s.rejectedAt,
      rejectionReason: s.rejectionReason,
      suspendedAt: s.suspendedAt,
      suspensionReason: s.suspensionReason,
      createdAt: s.createdAt,
    },
    subscriptions,
    /** What the next monthly invoice would be right now (per-user pricing; parents are free). */
    billing,
  });
});

schoolAccountRouter.post('/payments', async (req, res) => {
  const input = subscriptionPaymentSchema.parse(req.body);
  const payment = await submitSubscriptionPayment({ schoolId: req.schoolId, userId: req.user.id }, input);
  res.status(201).json({ payment });
});

/**
 * Asks for the next month's invoice, worked out from the school's billable
 * users now. 201 = new invoice; 200 = the waiting invoice was recalculated
 * (allowed until a payment is submitted for it).
 */
schoolAccountRouter.post('/renewals', async (req, res) => {
  const input = renewalSchema.parse(req.body ?? {});
  const { subscription, created } = await requestRenewal({ schoolId: req.schoolId, userId: req.user.id }, input);
  res.status(created ? 201 : 200).json({ subscription });
});
