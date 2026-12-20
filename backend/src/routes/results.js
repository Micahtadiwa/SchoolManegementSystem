// Results API (/api/results). Admins and teachers (RESULTS_VIEW_ROLES) see
// results of the classes in their scope and enter marks (teachers: their own
// subjects, while results are open); admins manage the workflow, grading
// scales and quick assessments (RESULTS_MANAGE_ROLES). Parents and students
// use /me (and /students/:id for their own children), published results only.
import { Router } from 'express';
import {
  RESULTS_MANAGE_ROLES,
  RESULTS_VIEW_ROLES,
  assessmentSchema,
  gradingScaleSchema,
  idField,
  marksQuerySchema,
  marksSaveSchema,
  resultsActionSchema,
  resultsFilterSchema,
  resultsTrendSchema,
  studentResultsQuerySchema,
} from '@smc/shared';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as results from '../services/results.js';

export const resultsRouter = Router();
const param = (req, name, what) => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};

resultsRouter.use(requireAuth);

// Any signed-in user: own children / themselves (published only); staff in scope.
resultsRouter.get('/me', async (req, res) => res.json(await results.getMine(req)));
resultsRouter.get('/students/:id', async (req, res) => res.json(await results.getStudentResults(req, param(req, 'id', 'Student'), studentResultsQuerySchema.parse(req.query))));

resultsRouter.use(requireRole(...RESULTS_VIEW_ROLES));
const manage = requireRole(...RESULTS_MANAGE_ROLES);

resultsRouter.get('/options', async (req, res) => res.json(await results.getOptions(req, z.object({ academicYearId: idField.optional() }).parse(req.query))));
resultsRouter.get('/dashboard', async (req, res) => res.json({ dashboard: await results.getDashboard(req, resultsFilterSchema.parse(req.query)) }));
resultsRouter.get('/trends', async (req, res) => res.json(await results.getTrends(req, resultsTrendSchema.parse(req.query))));
resultsRouter.get('/marks', async (req, res) => res.json({ sheet: await results.getMarksSheet(req, marksQuerySchema.parse(req.query)) }));
resultsRouter.put('/marks', async (req, res) => res.json(await results.saveMarks(req, marksSaveSchema.parse(req.body))));
resultsRouter.get('/grading', async (req, res) => res.json(await results.getGrading(req)));
resultsRouter.put('/grading', manage, async (req, res) => res.json(await results.saveGrading(req, gradingScaleSchema.parse(req.body))));
resultsRouter.post('/assessments', manage, async (req, res) => res.status(201).json(await results.createAssessment(req, assessmentSchema.parse(req.body))));
resultsRouter.get('/exams/:id/review', async (req, res) => res.json(await results.getReview(req, param(req, 'id', 'Examination'))));
resultsRouter.get('/exams/:id/analysis', async (req, res) => res.json(await results.getAnalysis(req, param(req, 'id', 'Examination'), z.object({ classId: idField.optional() }).parse(req.query))));
resultsRouter.post('/exams/:id/status', manage, async (req, res) => res.json(await results.changeStatus(req, param(req, 'id', 'Examination'), resultsActionSchema.parse(req.body))));
