import { Router } from 'express';
import { schoolRegistrationSchema } from '@smc/shared';
import { signToken, toPublicSchool, toPublicUser } from '../lib/auth.js';
import { listPublicPlans, registerSchool } from '../services/subscriptions.js';

/** Public routes (no sign-in): plans and school self-registration. */
export const registrationRouter = Router();

registrationRouter.get('/plans', async (_req, res) => {
  res.json({ plans: await listPublicPlans() });
});

/**
 * Registers a school and its first admin. The school starts PENDING: its admin
 * can sign in to submit payment, but cannot use the school system until a
 * platform admin verifies the payment and approves the school.
 */
registrationRouter.post('/registrations', async (req, res) => {
  const input = schoolRegistrationSchema.parse(req.body);
  const { school, admin, subscription } = await registerSchool(input);
  res.status(201).json({
    token: signToken(admin),
    user: toPublicUser(admin, school),
    school: toPublicSchool(school),
    subscription,
  });
});
