// Examinations API (/api/exams). Admins and teachers (EXAM_VIEW_ROLES) see
// exams, papers (confidential parts only for admins and the subject's
// teachers), the timetable, venues and invigilators; admins change everything
// (EXAM_MANAGE_ROLES); teachers prepare their own subjects' papers (details,
// documents, Draft / Ready). Parents and students get /published only.
// The school always comes from the token (req.db).
import { Router } from 'express';
import { z } from 'zod';
import {
  EXAM_MANAGE_ROLES,
  EXAM_VIEW_ROLES,
  examCancelSchema,
  examListQuerySchema,
  examSchema,
  examTimetableQuerySchema,
  examYearQuerySchema,
  idField,
  paperDetailsSchema,
  paperDocumentSchema,
  paperSchema,
  paperStatusSchema,
  publishSchema,
  scheduleSchema,
  sessionInvigilatorsSchema,
  sessionSchema,
  venueSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import { verifyFileToken } from '../lib/fileTokens.js';
import * as exams from '../services/exams.js';
import * as timetable from '../services/examTimetable.js';
import * as publish from '../services/examPublish.js';

export const examsRouter = Router();

const param = (req, name = 'id', what = 'Not found') => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
};

// ---- Paper documents by signed link (only people who may see the paper get one) ----
examsRouter.get('/papers/:paperId/documents/:docId/file', async (req, res) => {
  const paperId = param(req, 'paperId', 'Document not found');
  const docId = param(req, 'docId', 'Document not found');
  const schoolId = verifyFileToken(req.query.token, `exampaper:${docId}`);
  if (!schoolId) throw notFound('Document not found');
  const doc = await timetable.getPaperDocumentFile(schoolId, paperId, docId);
  if (!doc) throw notFound('Document not found');
  res.set({ 'Cache-Control': 'private, max-age=300', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
  if (req.query.download === '1') res.attachment(doc.fileName);
  res.type(doc.mimeType).send(doc.data);
});

examsRouter.use(requireAuth);

/** Parents and students: published timetables of their own classes (any signed-in role). */
examsRouter.get('/published', async (req, res) => res.json(await publish.getPublishedForFamily(req)));

examsRouter.use(requireRole(...EXAM_VIEW_ROLES));
const manage = requireRole(...EXAM_MANAGE_ROLES);

const slotQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  paperId: idField.optional(),
});
const checkSchema = z.object({
  paperId: idField.nullish(),
  durationMinutes: z.coerce.number().int().min(1).max(600).nullish(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter the start time as HH:MM'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter the end time as HH:MM'),
  classIds: z.array(idField).max(200).optional(),
  sessions: z.array(sessionSchema).max(30).optional(),
});

examsRouter.get('/options', async (req, res) => res.json(await exams.getExamOptions(req, examYearQuerySchema.parse(req.query))));
examsRouter.get('/dashboard', async (req, res) => res.json({ dashboard: await exams.getExamDashboard(req, examYearQuerySchema.parse(req.query)) }));
examsRouter.get('/timetable', async (req, res) => res.json(await timetable.getTimetable(req, examTimetableQuerySchema.parse(req.query))));

// Venues
examsRouter.get('/venues', async (req, res) => res.json(await timetable.listVenues(req, examYearQuerySchema.parse(req.query))));
examsRouter.post('/venues', manage, async (req, res) => res.status(201).json({ venue: await timetable.createVenue(req, venueSchema.parse(req.body)) }));
examsRouter.put('/venues/:id', manage, async (req, res) => res.json({ venue: await timetable.updateVenue(req, param(req, 'id', 'Venue not found'), venueSchema.parse(req.body)) }));
examsRouter.delete('/venues/:id', manage, async (req, res) => {
  await timetable.deleteVenue(req, param(req, 'id', 'Venue not found'));
  res.status(204).end();
});

// Invigilators
examsRouter.get('/invigilators', async (req, res) => res.json(await timetable.listInvigilators(req, slotQuery.parse(req.query))));
examsRouter.put('/sessions/:id/invigilators', manage, async (req, res) =>
  res.json(await timetable.setSessionInvigilators(req, param(req, 'id', 'Timetable entry not found'), sessionInvigilatorsSchema.parse(req.body))),
);

// Papers
examsRouter.get('/papers/:paperId', async (req, res) => res.json({ paper: await timetable.getPaper(req, param(req, 'paperId', 'Paper not found')) }));
examsRouter.put('/papers/:paperId', manage, async (req, res) => res.json({ paper: await timetable.updatePaper(req, param(req, 'paperId', 'Paper not found'), paperSchema.parse(req.body)) }));
examsRouter.delete('/papers/:paperId', manage, async (req, res) => {
  await timetable.deletePaper(req, param(req, 'paperId', 'Paper not found'));
  res.status(204).end();
});
/** Admins, or a teacher of the subject (checked in the service). */
examsRouter.put('/papers/:paperId/details', async (req, res) => res.json({ paper: await timetable.updatePaperDetails(req, param(req, 'paperId', 'Paper not found'), paperDetailsSchema.parse(req.body)) }));
examsRouter.post('/papers/:paperId/status', async (req, res) => res.json({ paper: await timetable.setPaperStatus(req, param(req, 'paperId', 'Paper not found'), paperStatusSchema.parse(req.body)) }));
examsRouter.post('/papers/:paperId/documents', async (req, res) => res.status(201).json({ paper: await timetable.addPaperDocument(req, param(req, 'paperId', 'Paper not found'), paperDocumentSchema.parse(req.body)) }));
examsRouter.delete('/papers/:paperId/documents/:docId', async (req, res) =>
  res.json({ paper: await timetable.deletePaperDocument(req, param(req, 'paperId', 'Paper not found'), param(req, 'docId', 'Document not found')) }),
);
/** A timetable entry: the paper's date and time + its sittings (venue, classes, invigilators). */
examsRouter.put('/papers/:paperId/schedule', manage, async (req, res) => res.json(await timetable.saveSchedule(req, param(req, 'paperId', 'Paper not found'), scheduleSchema.parse(req.body))));
examsRouter.delete('/papers/:paperId/schedule', manage, async (req, res) => res.json({ paper: await timetable.clearSchedule(req, param(req, 'paperId', 'Paper not found')) }));

// Exams
examsRouter.get('/', async (req, res) => res.json(await exams.listExams(req, examListQuerySchema.parse(req.query))));
examsRouter.post('/', manage, async (req, res) => res.status(201).json({ exam: await exams.createExam(req, examSchema.parse(req.body)) }));
examsRouter.get('/:id', async (req, res) => res.json({ exam: await exams.getExam(req, param(req, 'id', 'Examination not found')) }));
examsRouter.put('/:id', manage, async (req, res) => res.json({ exam: await exams.updateExam(req, param(req, 'id', 'Examination not found'), examSchema.parse(req.body)) }));
examsRouter.post('/:id/submit', manage, async (req, res) => res.json({ exam: await exams.submitExam(req, param(req, 'id', 'Examination not found')) }));
examsRouter.post('/:id/cancel', manage, async (req, res) => res.json(await exams.cancelExam(req, param(req, 'id', 'Examination not found'), examCancelSchema.parse(req.body))));
examsRouter.post('/:id/archive', manage, async (req, res) => res.json({ exam: await exams.archiveExam(req, param(req, 'id', 'Examination not found')) }));
examsRouter.post('/:id/restore', manage, async (req, res) => res.json({ exam: await exams.restoreExam(req, param(req, 'id', 'Examination not found')) }));
examsRouter.post('/:id/papers', manage, async (req, res) => res.status(201).json({ paper: await timetable.createPaper(req, param(req, 'id', 'Examination not found'), paperSchema.parse(req.body)) }));
/** Checks a slot for clashes without saving (paper and timetable forms). */
examsRouter.post('/:id/check', async (req, res) => res.json(await timetable.checkPlan(req, param(req, 'id', 'Examination not found'), checkSchema.parse(req.body))));
examsRouter.get('/:id/publication', async (req, res) => res.json(await publish.getPublicationPreview(req, param(req, 'id', 'Examination not found'))));
examsRouter.post('/:id/publish', manage, async (req, res) => res.json(await publish.publishExam(req, param(req, 'id', 'Examination not found'), publishSchema.parse(req.body))));
