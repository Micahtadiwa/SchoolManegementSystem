// Report cards API (/api/report-cards). Admins generate, comment and publish
// (REPORT_CARD_MANAGE_ROLES); teachers view cards of their classes and the
// class teacher writes the teacher's comment; parents and students open their
// own published cards (/me, /:id).
import { Router } from 'express';
import { z } from 'zod';
import {
  REPORT_CARD_MANAGE_ROLES,
  REPORT_CARD_VIEW_ROLES,
  idField,
  reportCardCommentsSchema,
  reportCardGenerateSchema,
  reportCardListSchema,
  reportCardPublishSchema,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as cards from '../services/reportCards.js';

export const reportCardsRouter = Router();
const cardId = (req) => {
  const parsed = idField.safeParse(req.params.id);
  if (!parsed.success) throw notFound('Report card not found');
  return parsed.data;
};
const staff = requireRole(...REPORT_CARD_VIEW_ROLES);
const manage = requireRole(...REPORT_CARD_MANAGE_ROLES);

reportCardsRouter.use(requireAuth);
reportCardsRouter.get('/me', async (req, res) => res.json(await cards.getMine(req)));
reportCardsRouter.get('/options', staff, async (req, res) => res.json(await cards.getOptions(req, z.object({ academicYearId: idField.optional() }).parse(req.query))));
reportCardsRouter.get('/', staff, async (req, res) => res.json(await cards.listCards(req, reportCardListSchema.parse(req.query))));
reportCardsRouter.post('/generate', manage, async (req, res) => res.json(await cards.generateCards(req, reportCardGenerateSchema.parse(req.body))));
reportCardsRouter.post('/publish', manage, async (req, res) => res.json(await cards.publishCards(req, reportCardPublishSchema.parse(req.body))));
/** Staff in scope; parents / students only when published (checked in the service). */
reportCardsRouter.get('/:id', async (req, res) => res.json({ card: await cards.getCard(req, cardId(req)) }));
reportCardsRouter.put('/:id/comments', staff, async (req, res) => res.json({ card: await cards.saveComments(req, cardId(req), reportCardCommentsSchema.parse(req.body)) }));
reportCardsRouter.post('/:id/unpublish', manage, async (req, res) => res.json({ card: await cards.unpublishCard(req, cardId(req)) }));
