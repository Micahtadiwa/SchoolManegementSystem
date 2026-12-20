// Password Reset Management (admins only): find a user, give them a temporary
// password, see the history. The school always comes from the token.
import { Router } from 'express';
import {
  PASSWORD_RESET_ROLES,
  idField,
  passwordResetHistorySchema,
  passwordResetSchema,
  passwordResetSearchSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as resets from '../services/passwordResets.js';

export const passwordResetsRouter = Router();

const userId = (req) => {
  const parsed = idField.safeParse(req.params.id);
  if (!parsed.success) throw notFound('User not found');
  return parsed.data;
};

passwordResetsRouter.use(requireAuth, requireRole(...PASSWORD_RESET_ROLES));

passwordResetsRouter.get('/users', async (req, res) => res.json(await resets.searchUsers(req, passwordResetSearchSchema.parse(req.query))));
passwordResetsRouter.get('/users/:id', async (req, res) => res.json(await resets.getUser(req, userId(req))));
passwordResetsRouter.post('/users/:id/reset', async (req, res) =>
  res.json(await resets.resetUserPassword(req, userId(req), passwordResetSchema.parse(req.body ?? {}))));
passwordResetsRouter.get('/history', async (req, res) => res.json(await resets.listHistory(req, passwordResetHistorySchema.parse(req.query))));
