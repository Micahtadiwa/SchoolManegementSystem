// Classes & Subjects API (/api/academics): academic years and terms, grade
// settings, classes, teacher allocations and student promotion. Admins and
// teachers can view (ACADEMIC_VIEW_ROLES; teachers read-only); only admins
// change anything (ACADEMIC_MANAGE_ROLES). The school always comes from the token.
import { Router } from 'express';
import {
  ACADEMIC_MANAGE_ROLES,
  ACADEMIC_VIEW_ROLES,
  academicYearSchema,
  allocationQuerySchema,
  allocationSchema,
  classListQuerySchema,
  classSchema,
  classStudentsQuerySchema,
  classSubjectTeacherSchema,
  classTeachingModelSchema,
  classTeachingModelsSchema,
  coTeacherSchema,
  teachingStructureQuerySchema,
  classUpdateSchema,
  copyYearSchema,
  idField,
  promotionHistoryQuerySchema,
  promotionQuerySchema,
  promotionSchema,
  schoolLevelSchema,
  setClassTeacherSchema,
} from '@smc/shared';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as academics from '../services/academics.js';
import * as classes from '../services/classes.js';
import * as promotion from '../services/promotion.js';

export const academicsRouter = Router();

const param = (req, name = 'id', what = 'Record') => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};
const levelParam = (req) => {
  const parsed = z.coerce.number().int().min(1).max(1000).safeParse(req.params.levelId);
  if (!parsed.success) throw notFound('Grade or form not found');
  return parsed.data;
};
const yearQuery = (req) => z.object({ academicYearId: idField.optional() }).catch({}).parse(req.query).academicYearId ?? null;
const manage = requireRole(...ACADEMIC_MANAGE_ROLES);

academicsRouter.use(requireAuth, requireRole(...ACADEMIC_VIEW_ROLES));

// Dashboard and choices
academicsRouter.get('/overview', async (req, res) => res.json({ overview: await academics.getAcademicOverview(req, yearQuery(req)) }));
academicsRouter.get('/options', async (req, res) => res.json(await academics.getAcademicOptions(req)));

// Academic years and terms
academicsRouter.get('/years', async (req, res) => res.json({ years: await academics.listYears(req) }));
academicsRouter.post('/years', manage, async (req, res) => res.status(201).json({ year: await academics.createYear(req, academicYearSchema.parse(req.body)) }));
academicsRouter.put('/years/:id', manage, async (req, res) => res.json({ year: await academics.updateYear(req, param(req, 'id', 'Academic year'), academicYearSchema.parse(req.body)) }));
academicsRouter.post('/years/:id/activate', manage, async (req, res) => res.json({ year: await academics.activateYear(req, param(req, 'id', 'Academic year')) }));
academicsRouter.post('/years/:id/archive', manage, async (req, res) => res.json({ year: await academics.archiveYear(req, param(req, 'id', 'Academic year')) }));
academicsRouter.post('/years/:id/restore', manage, async (req, res) => res.json({ year: await academics.restoreYear(req, param(req, 'id', 'Academic year')) }));
academicsRouter.post('/years/:id/copy', manage, async (req, res) => res.json(await academics.copyYear(req, param(req, 'id', 'Academic year'), copyYearSchema.parse(req.body))));

// Grades and forms
academicsRouter.get('/levels', async (req, res) => res.json(await academics.listLevels(req, yearQuery(req))));
academicsRouter.put('/levels/:levelId', manage, async (req, res) => res.json(await academics.updateLevel(req, levelParam(req), schoolLevelSchema.parse(req.body))));

// Classes
academicsRouter.get('/classes', async (req, res) => res.json(await classes.listClasses(req, classListQuerySchema.parse(req.query))));
academicsRouter.post('/classes', manage, async (req, res) => res.status(201).json({ class: await classes.createClass(req, classSchema.parse(req.body)) }));
academicsRouter.get('/classes/:id', async (req, res) => res.json({ class: await classes.getClass(req, param(req, 'id', 'Class')) }));
academicsRouter.put('/classes/:id', manage, async (req, res) => res.json({ class: await classes.updateClass(req, param(req, 'id', 'Class'), classUpdateSchema.parse(req.body)) }));
academicsRouter.post('/classes/:id/archive', manage, async (req, res) => res.json({ class: await classes.archiveClass(req, param(req, 'id', 'Class')) }));
academicsRouter.post('/classes/:id/restore', manage, async (req, res) => res.json({ class: await classes.restoreClass(req, param(req, 'id', 'Class')) }));
academicsRouter.get('/classes/:id/students', async (req, res) => res.json(await classes.listClassStudents(req, param(req, 'id', 'Class'), classStudentsQuerySchema.parse(req.query))));
academicsRouter.put('/classes/:id/class-teacher', manage, async (req, res) => res.json({ class: await classes.setClassTeacher(req, param(req, 'id', 'Class'), setClassTeacherSchema.parse(req.body)) }));
academicsRouter.put('/classes/:id/subjects/:subjectId', manage, async (req, res) =>
  res.json({ class: await classes.setClassSubjectTeacher(req, param(req, 'id', 'Class'), param(req, 'subjectId', 'Subject'), classSubjectTeacherSchema.parse(req.body)) }),
);

// Co-teachers: several teachers share one subject in a class (when the school allows it)
academicsRouter.post('/classes/:id/subjects/:subjectId/co-teachers', manage, async (req, res) =>
  res.json({ class: await classes.addCoTeacher(req, param(req, 'id', 'Class'), param(req, 'subjectId', 'Subject'), coTeacherSchema.parse(req.body)) }),
);
academicsRouter.delete('/classes/:id/subjects/:subjectId/co-teachers/:staffId', manage, async (req, res) =>
  res.json({ class: await classes.removeCoTeacher(req, param(req, 'id', 'Class'), param(req, 'subjectId', 'Subject'), param(req, 'staffId', 'Teacher')) }),
);

// Teaching models and the whole year's teaching structure
academicsRouter.put('/classes/:id/teaching-model', manage, async (req, res) => {
  const id = param(req, 'id', 'Class');
  await classes.setTeachingModels(req, { classes: [{ classId: id, ...classTeachingModelSchema.parse(req.body) }] });
  res.json({ class: await classes.getClass(req, id) });
});
academicsRouter.put('/teaching-models', manage, async (req, res) => res.json(await classes.setTeachingModels(req, classTeachingModelsSchema.parse(req.body))));
academicsRouter.get('/teaching-structure', manage, async (req, res) => res.json(await classes.getTeachingStructure(req, teachingStructureQuerySchema.parse(req.query))));

// Teacher allocations
academicsRouter.get('/allocations', async (req, res) => res.json(await classes.listAllocations(req, allocationQuerySchema.parse(req.query))));
academicsRouter.post('/allocations', manage, async (req, res) => res.json(await classes.addAllocations(req, allocationSchema.parse(req.body))));
academicsRouter.delete('/allocations/:id', manage, async (req, res) => res.json(await classes.removeAllocation(req, param(req, 'id', 'Allocation'))));

// Student promotion (admins only: it shows and changes every student's placement)
academicsRouter.get('/promotion', manage, async (req, res) => res.json(await promotion.getPromotionCandidates(req, promotionQuerySchema.parse(req.query))));
academicsRouter.post('/promotion', manage, async (req, res) => res.json(await promotion.promoteStudents(req, promotionSchema.parse(req.body))));
academicsRouter.get('/promotion/history', manage, async (req, res) => res.json(await promotion.listPromotionHistory(req, promotionHistoryQuerySchema.parse(req.query))));
