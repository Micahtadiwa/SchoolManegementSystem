// Attendance API (/api/attendance). Staff (ATTENDANCE_STAFF_ROLES) open the
// dashboard, registers and reports: admins for the whole school, teachers for
// the classes they teach, bursars read-only. Only admins and teachers save
// registers (checked again in the service per class). Student histories are
// also open to a linked parent and to the student themselves; /me is the
// family view. The school always comes from the token (req.db).
import { Router } from 'express';
import {
  ATTENDANCE_MANAGE_ROLES,
  ATTENDANCE_STAFF_ROLES,
  attendanceDashboardQuerySchema,
  attendanceHistoryQuerySchema,
  attendanceOptionsQuerySchema,
  attendanceReportQuerySchema,
  idField,
  registerQuerySchema,
  registerSaveSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import * as attendance from '../services/attendance.js';

export const attendanceRouter = Router();
attendanceRouter.use(requireAuth);

const staff = requireRole(...ATTENDANCE_STAFF_ROLES);
const manage = requireRole(...ATTENDANCE_MANAGE_ROLES);

attendanceRouter.get('/options', staff, async (req, res) => {
  res.json(await attendance.getOptions(req, attendanceOptionsQuerySchema.parse(req.query)));
});

attendanceRouter.get('/dashboard', staff, async (req, res) => {
  res.json({ dashboard: await attendance.getDashboard(req, attendanceDashboardQuerySchema.parse(req.query)) });
});

attendanceRouter.get('/register', staff, async (req, res) => {
  res.json({ register: await attendance.getRegister(req, registerQuerySchema.parse(req.query)) });
});

/** Saves new marks and changes for the students sent (creates and updates in one call). */
attendanceRouter.put('/register', manage, async (req, res) => {
  res.json(await attendance.saveRegister(req, registerSaveSchema.parse(req.body)));
});

attendanceRouter.get('/reports', staff, async (req, res) => {
  res.json({ report: await attendance.getReports(req, attendanceReportQuerySchema.parse(req.query)) });
});

/** Any signed-in role; the service checks the user may see this student. */
attendanceRouter.get('/students/:id', async (req, res) => {
  res.json({ history: await attendance.getStudentHistory(req, idField.parse(req.params.id), attendanceHistoryQuerySchema.parse(req.query)) });
});

/** Parents: their linked children. Students: themselves. */
attendanceRouter.get('/me', async (req, res) => {
  res.json(await attendance.getMine(req));
});
