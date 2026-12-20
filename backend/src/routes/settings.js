import { Router } from 'express';
import { ROLES, schoolSettingsSchema } from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getSettings, updateSettings } from '../services/settings.js';

export const settingsRouter = Router();

// The school is always the signed-in user's own (req.schoolId); there is no school id in the URL.
settingsRouter.use(requireAuth);

settingsRouter.get('/', async (req, res) => {
  res.json({ settings: await getSettings(req.db, req.schoolId) });
});

settingsRouter.put('/', requireRole(ROLES.ADMIN), async (req, res) => {
  const data = schoolSettingsSchema.parse(req.body);
  res.json({ settings: await updateSettings(req.db, req.schoolId, data) });
});
