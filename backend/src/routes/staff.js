import { Router } from 'express';
import {
  STAFF_MANAGE_ROLES,
  assignmentQuerySchema,
  classTeacherSchema,
  departmentSchema,
  idField,
  staffAccountCreateSchema,
  staffAccountLinkSchema,
  staffAccountUpdateSchema,
  staffArchiveSchema,
  staffCreateSchema,
  staffDocumentSchema,
  staffListQuerySchema,
  staffPasswordResetSchema,
  staffUpdateSchema,
  teachingAssignmentSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import { verifyFileToken } from '../lib/fileTokens.js';
import * as staff from '../services/staff.js';

export const staffRouter = Router();

const param = (req, name = 'id', what = 'Staff member') => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};

// ---- Private files by signed link (an <img> can't send the Authorization header) ----
function sendFile(res, file, { cacheSeconds, download = false }) {
  res.set({
    'Cache-Control': `private, max-age=${cacheSeconds}`,
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  if (download) res.attachment(file.fileName);
  res.type(file.mimeType).send(file.data);
}

staffRouter.get('/:id/photo', async (req, res) => {
  const staffId = param(req);
  const schoolId = verifyFileToken(req.query.token, `staffphoto:${staffId}`);
  if (!schoolId) throw notFound('Photo not found');
  const photo = await staff.getStaffPhoto(schoolId, staffId);
  if (!photo) throw notFound('Photo not found');
  sendFile(res, photo, { cacheSeconds: 3600 });
});

staffRouter.get('/:id/documents/:docId/file', async (req, res) => {
  const staffId = param(req);
  const docId = param(req, 'docId', 'Document');
  const schoolId = verifyFileToken(req.query.token, `staffdoc:${docId}`);
  if (!schoolId) throw notFound('Document not found');
  const doc = await staff.getStaffDocumentFile(schoolId, staffId, docId);
  if (!doc) throw notFound('Document not found');
  sendFile(res, doc, { cacheSeconds: 300, download: req.query.download === '1' });
});

// ---- Everything else: school admins only (staff records are private) ----
staffRouter.use(requireAuth, requireRole(...STAFF_MANAGE_ROLES));

staffRouter.get('/overview', async (req, res) => res.json({ overview: await staff.getStaffOverview(req) }));
staffRouter.get('/options', async (req, res) => res.json({ options: await staff.getStaffOptions(req) }));
staffRouter.get('/next-staff-number', async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.employmentDate ?? '')) ? req.query.employmentDate : undefined;
  res.json({ staffNumber: await staff.previewStaffNumber(req, date) });
});
staffRouter.get('/workload', async (req, res) => {
  const { academicYear } = assignmentQuerySchema.parse(req.query);
  res.json(await staff.getWorkload(req, academicYear));
});
staffRouter.get('/linkable-accounts', async (req, res) => res.json({ accounts: await staff.listLinkableAccounts(req) }));

// Departments
staffRouter.get('/departments', async (req, res) => res.json({ departments: await staff.listDepartments(req) }));
staffRouter.post('/departments', async (req, res) => res.status(201).json({ department: await staff.createDepartment(req, departmentSchema.parse(req.body)) }));
staffRouter.post('/departments/suggested', async (req, res) => res.json({ departments: await staff.addSuggestedDepartments(req) }));
staffRouter.get('/departments/:deptId', async (req, res) => res.json({ department: await staff.getDepartment(req, param(req, 'deptId', 'Department')) }));
staffRouter.put('/departments/:deptId', async (req, res) =>
  res.json({ department: await staff.updateDepartment(req, param(req, 'deptId', 'Department'), departmentSchema.parse(req.body)) }),
);

// Staff records
staffRouter.get('/', async (req, res) => res.json(await staff.listStaff(req, staffListQuerySchema.parse(req.query))));
staffRouter.post('/', async (req, res) => res.status(201).json({ staff: await staff.createStaff(req, staffCreateSchema.parse(req.body)) }));
staffRouter.get('/:id', async (req, res) => res.json({ staff: await staff.getStaff(req, param(req)) }));
staffRouter.put('/:id', async (req, res) => res.json({ staff: await staff.updateStaff(req, param(req), staffUpdateSchema.parse(req.body)) }));
staffRouter.post('/:id/archive', async (req, res) => res.json({ staff: await staff.archiveStaff(req, param(req), staffArchiveSchema.parse(req.body)) }));
staffRouter.post('/:id/restore', async (req, res) => res.json({ staff: await staff.restoreStaff(req, param(req)) }));

// Teaching assignments
staffRouter.get('/:id/assignments', async (req, res) => {
  const { academicYear } = assignmentQuerySchema.parse(req.query);
  res.json({ assignments: await staff.getAssignments(req, param(req), academicYear) });
});
staffRouter.post('/:id/assignments', async (req, res) =>
  res.json({ assignments: await staff.addAssignments(req, param(req), teachingAssignmentSchema.parse(req.body)) }),
);
staffRouter.delete('/:id/assignments/:assignmentId', async (req, res) =>
  res.json({ assignments: await staff.removeAssignment(req, param(req), param(req, 'assignmentId', 'Assignment')) }),
);
staffRouter.post('/:id/class-teacher', async (req, res) =>
  res.json({ assignments: await staff.setClassTeacher(req, param(req), classTeacherSchema.parse(req.body)) }),
);
staffRouter.delete('/:id/class-teacher/:classId', async (req, res) =>
  res.json({ assignments: await staff.removeClassTeacher(req, param(req), param(req, 'classId', 'Class')) }),
);

// Sign-in account
staffRouter.post('/:id/account', async (req, res) => res.status(201).json(await staff.createAccount(req, param(req), staffAccountCreateSchema.parse(req.body))));
staffRouter.post('/:id/account/link', async (req, res) => res.json(await staff.linkAccount(req, param(req), staffAccountLinkSchema.parse(req.body))));
staffRouter.patch('/:id/account', async (req, res) => res.json(await staff.updateAccount(req, param(req), staffAccountUpdateSchema.parse(req.body))));
staffRouter.post('/:id/account/reset-password', async (req, res) =>
  res.json(await staff.resetAccountPassword(req, param(req), staffPasswordResetSchema.parse(req.body ?? {}))),
);

// Documents
staffRouter.post('/:id/documents', async (req, res) =>
  res.status(201).json({ document: await staff.addStaffDocument(req, param(req), staffDocumentSchema.parse(req.body)) }),
);
staffRouter.delete('/:id/documents/:docId', async (req, res) => {
  await staff.deleteStaffDocument(req, param(req), param(req, 'docId', 'Document'));
  res.status(204).end();
});
