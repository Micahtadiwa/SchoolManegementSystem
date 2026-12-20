import { Router } from 'express';
import { z } from 'zod';
import {
  STUDENT_ACCOUNT_ROLES,
  STUDENT_DOCUMENT_ROLES,
  STUDENT_MANAGE_ROLES,
  STUDENT_MEDICAL_ROLES,
  STUDENT_VIEW_ROLES,
  academicYearField,
  studentAccountCreateSchema,
  studentAccountUpdateSchema,
  studentArchiveSchema,
  studentCreateSchema,
  studentDocumentSchema,
  studentListQuerySchema,
  studentMedicalSchema,
  studentPasswordResetSchema,
  studentTransferSchema,
  studentUpdateSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import { verifyFileToken } from '../lib/fileTokens.js';
import {
  addStudentDocument,
  archiveStudent,
  createStudent,
  createStudentAccount,
  deleteStudentDocument,
  getStudent,
  getStudentDocumentFile,
  getStudentOptions,
  getStudentPhoto,
  getStudentStats,
  listStudents,
  previewAdmissionNumber,
  resetStudentPassword,
  restoreStudent,
  searchGuardians,
  transferStudent,
  updateStudent,
  updateStudentAccount,
  updateStudentMedical,
} from '../services/students.js';

export const studentsRouter = Router();

const id = z.string().trim().min(1).max(30);
const param = (req, name = 'id') => {
  const parsed = id.safeParse(req.params[name]);
  if (!parsed.success) throw notFound('Student not found');
  return parsed.data;
};

// ---- Private files by signed link (an <img> can't send the Authorization header) ----
// The token names one file of one school (lib/fileTokens.js); only roles that
// may see the file are ever given one.

function sendFile(res, file, { cacheSeconds, download = false }) {
  res.set({
    'Cache-Control': `private, max-age=${cacheSeconds}`,
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  if (download) res.attachment(file.fileName);
  res.type(file.mimeType).send(file.data);
}

studentsRouter.get('/:id/photo', async (req, res) => {
  const studentId = param(req);
  const schoolId = verifyFileToken(req.query.token, `photo:${studentId}`);
  if (!schoolId) throw notFound('Photo not found');
  const photo = await getStudentPhoto(schoolId, studentId);
  if (!photo) throw notFound('Photo not found');
  sendFile(res, photo, { cacheSeconds: 3600 });
});

studentsRouter.get('/:id/documents/:docId/file', async (req, res) => {
  const studentId = param(req);
  const docId = param(req, 'docId');
  const schoolId = verifyFileToken(req.query.token, `doc:${docId}`);
  if (!schoolId) throw notFound('Document not found');
  const doc = await getStudentDocumentFile(schoolId, studentId, docId);
  if (!doc) throw notFound('Document not found');
  // PDFs and images open in the browser; ?download=1 saves the file instead.
  sendFile(res, doc, { cacheSeconds: 300, download: req.query.download === '1' });
});

// ---- Everything else needs a signed-in user of a usable school ----
studentsRouter.use(requireAuth, requireRole(...STUDENT_VIEW_ROLES));

const manage = requireRole(...STUDENT_MANAGE_ROLES);

studentsRouter.get('/stats', async (req, res) => {
  res.json({ stats: await getStudentStats(req) });
});

studentsRouter.get('/options', async (req, res) => {
  res.json({ options: await getStudentOptions(req) });
});

studentsRouter.get('/next-admission-number', manage, async (req, res) => {
  const year = academicYearField.optional().safeParse(req.query.academicYear || undefined);
  res.json({ admissionNumber: await previewAdmissionNumber(req, year.success ? year.data : undefined) });
});

studentsRouter.get('/guardians', manage, async (req, res) => {
  const q = z.string().trim().max(100).catch('').parse(req.query.q ?? '');
  res.json({ guardians: await searchGuardians(req, q) });
});

studentsRouter.get('/', async (req, res) => {
  res.json(await listStudents(req, studentListQuerySchema.parse(req.query)));
});

studentsRouter.post('/', manage, async (req, res) => {
  const created = await createStudent(req, studentCreateSchema.parse(req.body));
  res.status(201).json({ student: created });
});

studentsRouter.get('/:id', async (req, res) => {
  res.json({ student: await getStudent(req, param(req)) });
});

studentsRouter.put('/:id', manage, async (req, res) => {
  res.json({ student: await updateStudent(req, param(req), studentUpdateSchema.parse(req.body)) });
});

studentsRouter.put('/:id/medical', requireRole(...STUDENT_MEDICAL_ROLES), async (req, res) => {
  res.json({ medical: await updateStudentMedical(req, param(req), studentMedicalSchema.parse(req.body)) });
});

studentsRouter.post('/:id/transfer', manage, async (req, res) => {
  res.json({ student: await transferStudent(req, param(req), studentTransferSchema.parse(req.body)) });
});

studentsRouter.post('/:id/archive', manage, async (req, res) => {
  res.json({ student: await archiveStudent(req, param(req), studentArchiveSchema.parse(req.body)) });
});

studentsRouter.post('/:id/restore', manage, async (req, res) => {
  res.json({ student: await restoreStudent(req, param(req)) });
});

// ---- The student's own sign-in account (admins only) ----
const manageAccount = requireRole(...STUDENT_ACCOUNT_ROLES);

studentsRouter.post('/:id/account', manageAccount, async (req, res) => {
  res.status(201).json(await createStudentAccount(req, param(req), studentAccountCreateSchema.parse(req.body)));
});

studentsRouter.patch('/:id/account', manageAccount, async (req, res) => {
  res.json(await updateStudentAccount(req, param(req), studentAccountUpdateSchema.parse(req.body)));
});

studentsRouter.post('/:id/account/reset-password', manageAccount, async (req, res) => {
  res.json(await resetStudentPassword(req, param(req), studentPasswordResetSchema.parse(req.body ?? {})));
});

studentsRouter.post('/:id/documents', requireRole(...STUDENT_DOCUMENT_ROLES), async (req, res) => {
  const doc = await addStudentDocument(req, param(req), studentDocumentSchema.parse(req.body));
  res.status(201).json({ document: doc });
});

studentsRouter.delete('/:id/documents/:docId', requireRole(...STUDENT_DOCUMENT_ROLES), async (req, res) => {
  await deleteStudentDocument(req, param(req), param(req, 'docId'));
  res.status(204).end();
});
