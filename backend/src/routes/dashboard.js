// Home dashboard (/api/dashboard): real figures from the other modules for the
// signed-in user's own school, only the sections their role may see
// (services/dashboard.js). Any school role.
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getDashboard } from '../services/dashboard.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);
dashboardRouter.get('/', async (req, res) => res.json(await getDashboard(req)));
