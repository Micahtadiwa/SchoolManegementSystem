// The school's subjects (the existing Subject table), owned by Classes &
// Subjects. Admins and teachers can list them (ACADEMIC_VIEW_ROLES; the list
// carries the grades that take each subject in a year); only admins add,
// edit, deactivate, delete and choose grades (ACADEMIC_MANAGE_ROLES).
// The Staff module's subject card uses the same endpoints.
import { Router } from 'express';
import { ACADEMIC_MANAGE_ROLES, ACADEMIC_VIEW_ROLES, idField, subjectOfferingsSchema, subjectSchema } from '@smc/shared';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import { addSuggestedSubjects, createSubject, updateSubject } from '../services/subjects.js';
import { deleteSubject, listSubjectsForYear, setSubjectOfferings } from '../services/classes.js';

export const subjectsRouter = Router();
subjectsRouter.use(requireAuth, requireRole(...ACADEMIC_VIEW_ROLES));
const manage = requireRole(...ACADEMIC_MANAGE_ROLES);

const subjectId = (req) => {
  const parsed = idField.safeParse(req.params.id);
  if (!parsed.success) throw notFound('Subject not found');
  return parsed.data;
};
const yearQuery = (req) => z.object({ academicYearId: idField.optional() }).catch({}).parse(req.query).academicYearId ?? null;

subjectsRouter.get('/', async (req, res) => res.json(await listSubjectsForYear(req, yearQuery(req))));
subjectsRouter.post('/', manage, async (req, res) => res.status(201).json({ subject: await createSubject(req, subjectSchema.parse(req.body)) }));
subjectsRouter.post('/suggested', manage, async (req, res) => {
  await addSuggestedSubjects(req);
  res.json(await listSubjectsForYear(req, null));
});
subjectsRouter.put('/:id', manage, async (req, res) => res.json({ subject: await updateSubject(req, subjectId(req), subjectSchema.parse(req.body)) }));
subjectsRouter.put('/:id/offerings', manage, async (req, res) => res.json(await setSubjectOfferings(req, subjectId(req), subjectOfferingsSchema.parse(req.body))));
subjectsRouter.delete('/:id', manage, async (req, res) => res.json(await deleteSubject(req, subjectId(req))));
