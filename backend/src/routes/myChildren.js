// GET /api/my-children: the signed-in user's own children (through their
// guardian record). Any school role; nothing about other students.
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getMyChildren } from '../services/myChildren.js';

export const myChildrenRouter = Router();

myChildrenRouter.get('/', requireAuth, async (req, res) => res.json(await getMyChildren(req)));
