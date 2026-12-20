// In-app notifications of the signed-in user (/api/notifications): the bell in
// the top bar. Any school role; a user only ever sees and changes their own.
// Created by modules (e.g. Attendance tells parents about absences).
import { Router } from 'express';
import { idField } from '@smc/shared';
import { requireAuth } from '../middleware/auth.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const out = (n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, read: Boolean(n.readAt), at: n.createdAt });

notificationsRouter.get('/', async (req, res) => {
  const where = { userId: req.user.id };
  const [items, unread] = await Promise.all([
    req.db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30 }),
    req.db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  res.json({ items: items.map(out), unread });
});

notificationsRouter.post('/read-all', async (req, res) => {
  const { count } = await req.db.notification.updateMany({ where: { userId: req.user.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ updated: count });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  const { count } = await req.db.notification.updateMany({ where: { id: idField.parse(req.params.id), userId: req.user.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ updated: count });
});
