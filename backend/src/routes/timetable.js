// Timetable API (/api/timetable). Admins build and publish timetables and
// manage the school day and rooms (TIMETABLE_MANAGE_ROLES); teachers open
// published class timetables and their own teaching timetable
// (TIMETABLE_VIEW_ROLES); everyone signed in gets /me (a parent's children,
// a student's own class, a teacher's own lessons; published only).
import { Router } from 'express';
import { z } from 'zod';
import {
  TIMETABLE_MANAGE_ROLES,
  TIMETABLE_VIEW_ROLES,
  entryCheckSchema,
  entryCreateSchema,
  entryUpdateSchema,
  idField,
  periodsSaveSchema,
  roomSchema,
  timetableCreateSchema,
  timetableDashboardSchema,
  timetablePublishSchema,
  timetableQuerySchema,
  timetableSettingsSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as tt from '../services/timetable.js';

export const timetableRouter = Router();
const param = (req, name, what) => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};
const view = requireRole(...TIMETABLE_VIEW_ROLES);
const manage = requireRole(...TIMETABLE_MANAGE_ROLES);

timetableRouter.use(requireAuth);
timetableRouter.get('/me', async (req, res) => res.json(await tt.getMine(req)));

timetableRouter.get('/options', view, async (req, res) => res.json(await tt.getOptions(req, timetableQuerySchema.parse(req.query))));
timetableRouter.get('/dashboard', manage, async (req, res) => res.json({ dashboard: await tt.getDashboard(req, timetableDashboardSchema.parse(req.query)) }));

// School day
timetableRouter.get('/periods', view, async (req, res) => res.json(await tt.getPeriods(req)));
timetableRouter.put('/periods', manage, async (req, res) => res.json(await tt.savePeriods(req, periodsSaveSchema.parse(req.body))));
timetableRouter.put('/settings', manage, async (req, res) => res.json(await tt.saveDaySettings(req, timetableSettingsSchema.parse(req.body))));

// Rooms (the same rooms are exam venues)
timetableRouter.get('/rooms', manage, async (req, res) => res.json(await tt.listRooms(req, z.object({ timetableId: idField.optional() }).parse(req.query))));
timetableRouter.post('/rooms', manage, async (req, res) => res.status(201).json({ room: await tt.createRoom(req, roomSchema.parse(req.body)) }));
timetableRouter.put('/rooms/:id', manage, async (req, res) => res.json({ room: await tt.updateRoom(req, param(req, 'id', 'Room'), roomSchema.parse(req.body)) }));
timetableRouter.delete('/rooms/:id', manage, async (req, res) => {
  await tt.deleteRoom(req, param(req, 'id', 'Room'));
  res.status(204).end();
});

// Timetables
timetableRouter.post('/timetables', manage, async (req, res) => res.status(201).json(await tt.createTimetable(req, timetableCreateSchema.parse(req.body))));
timetableRouter.get('/timetables/:id', view, async (req, res) => res.json(await tt.getTimetable(req, param(req, 'id', 'Timetable'))));
timetableRouter.delete('/timetables/:id', manage, async (req, res) => {
  await tt.deleteTimetable(req, param(req, 'id', 'Timetable'));
  res.status(204).end();
});
timetableRouter.post('/timetables/:id/publish', manage, async (req, res) => res.json(await tt.publishTimetable(req, param(req, 'id', 'Timetable'), timetablePublishSchema.parse(req.body ?? {}))));
timetableRouter.post('/timetables/:id/archive', manage, async (req, res) => res.json(await tt.archiveTimetable(req, param(req, 'id', 'Timetable'))));
timetableRouter.post('/timetables/:id/restore', manage, async (req, res) => res.json(await tt.restoreTimetable(req, param(req, 'id', 'Timetable'))));
timetableRouter.get('/timetables/:id/overview', view, async (req, res) => res.json(await tt.getOverview(req, param(req, 'id', 'Timetable'))));
timetableRouter.get('/timetables/:id/classes/:classId', view, async (req, res) => res.json(await tt.getClassTimetable(req, param(req, 'id', 'Timetable'), param(req, 'classId', 'Class'))));
timetableRouter.get('/timetables/:id/teachers/:staffId', view, async (req, res) => res.json(await tt.getTeacherTimetable(req, param(req, 'id', 'Timetable'), param(req, 'staffId', 'Teacher'))));
timetableRouter.get('/timetables/:id/rooms/:roomId', manage, async (req, res) => res.json(await tt.getRoomTimetable(req, param(req, 'id', 'Timetable'), param(req, 'roomId', 'Room'))));

// Lessons
timetableRouter.post('/entries/check', manage, async (req, res) => res.json(await tt.checkEntry(req, entryCheckSchema.parse(req.body))));
timetableRouter.post('/entries', manage, async (req, res) => res.status(201).json(await tt.createEntry(req, entryCreateSchema.parse(req.body))));
timetableRouter.put('/entries/:id', manage, async (req, res) => res.json(await tt.updateEntry(req, param(req, 'id', 'Lesson'), entryUpdateSchema.parse(req.body))));
timetableRouter.delete('/entries/:id', manage, async (req, res) => {
  await tt.deleteEntry(req, param(req, 'id', 'Lesson'));
  res.status(204).end();
});
