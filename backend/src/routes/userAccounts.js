// User Account Management (admins only): every sign-in account of the school,
// summary figures, activation and deactivation. The school comes from the token.
import { Router } from 'express';
import { USER_ACCOUNT_ROLES, idField, userAccountListSchema, userAccountStatusSchema } from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as accounts from '../services/userAccounts.js';

export const userAccountsRouter = Router();

const userId = (req) => {
  const parsed = idField.safeParse(req.params.id);
  if (!parsed.success) throw notFound('User account not found');
  return parsed.data;
};

userAccountsRouter.use(requireAuth, requireRole(...USER_ACCOUNT_ROLES));

userAccountsRouter.get('/', async (req, res) => res.json(await accounts.listAccounts(req, userAccountListSchema.parse(req.query))));
userAccountsRouter.get('/:id', async (req, res) => res.json(await accounts.getAccount(req, userId(req))));
userAccountsRouter.post('/:id/status', async (req, res) =>
  res.json(await accounts.setAccountStatus(req, userId(req), userAccountStatusSchema.parse(req.body ?? {}))));
