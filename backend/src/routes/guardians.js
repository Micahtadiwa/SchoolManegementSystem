// Parents & Guardians API. Admins, bursars and teachers can look up guardians
// (GUARDIAN_VIEW_ROLES); only admins add, edit, link and manage parent
// accounts (GUARDIAN_MANAGE_ROLES). The school always comes from the token.
import { Router } from 'express';
import {
  GUARDIAN_MANAGE_ROLES,
  GUARDIAN_VIEW_ROLES,
  guardianLinkSchema,
  guardianLinkUpdateSchema,
  guardianListQuerySchema,
  guardianCreateSchema,
  guardianSchema,
  idField,
  parentAccountCreateSchema,
  parentAccountLinkSchema,
  parentAccountUpdateSchema,
  parentPasswordResetSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as guardians from '../services/guardians.js';

export const guardiansRouter = Router();

const param = (req, name = 'id', what = 'Guardian') => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};
const manage = requireRole(...GUARDIAN_MANAGE_ROLES);

guardiansRouter.use(requireAuth, requireRole(...GUARDIAN_VIEW_ROLES));

guardiansRouter.get('/stats', async (req, res) => res.json({ stats: await guardians.getGuardianStats(req) }));
guardiansRouter.get('/linkable-accounts', manage, async (req, res) => res.json({ accounts: await guardians.listLinkableParentAccounts(req) }));
guardiansRouter.get('/', async (req, res) => res.json(await guardians.listGuardians(req, guardianListQuerySchema.parse(req.query))));
// { guardian, accounts, schoolCode }: accounts says whether a parent account was made (its first password shown once).
guardiansRouter.post('/', manage, async (req, res) => res.status(201).json(await guardians.createGuardian(req, guardianCreateSchema.parse(req.body))));
guardiansRouter.get('/:id', async (req, res) => res.json({ guardian: await guardians.getGuardian(req, param(req)) }));
guardiansRouter.put('/:id', manage, async (req, res) => res.json({ guardian: await guardians.updateGuardian(req, param(req), guardianSchema.parse(req.body)) }));
guardiansRouter.delete('/:id', manage, async (req, res) => {
  await guardians.deleteGuardian(req, param(req));
  res.status(204).end();
});

// Links to students
guardiansRouter.post('/:id/students', manage, async (req, res) =>
  res.json({ guardian: await guardians.linkStudents(req, param(req), guardianLinkSchema.parse(req.body)) }));
guardiansRouter.patch('/:id/students/:studentId', manage, async (req, res) =>
  res.json({ guardian: await guardians.updateLink(req, param(req), param(req, 'studentId', 'Student'), guardianLinkUpdateSchema.parse(req.body)) }));
guardiansRouter.delete('/:id/students/:studentId', manage, async (req, res) =>
  res.json(await guardians.removeLink(req, param(req), param(req, 'studentId', 'Student'))));

// Parent sign-in account
guardiansRouter.post('/:id/account', manage, async (req, res) =>
  res.status(201).json(await guardians.createParentAccount(req, param(req), parentAccountCreateSchema.parse(req.body))));
guardiansRouter.post('/:id/account/link', manage, async (req, res) =>
  res.json(await guardians.linkParentAccount(req, param(req), parentAccountLinkSchema.parse(req.body))));
guardiansRouter.delete('/:id/account/link', manage, async (req, res) => res.json({ guardian: await guardians.unlinkAccount(req, param(req)) }));
guardiansRouter.patch('/:id/account', manage, async (req, res) =>
  res.json(await guardians.updateParentAccount(req, param(req), parentAccountUpdateSchema.parse(req.body))));
guardiansRouter.post('/:id/account/reset-password', manage, async (req, res) =>
  res.json(await guardians.resetParentPassword(req, param(req), parentPasswordResetSchema.parse(req.body ?? {}))));
