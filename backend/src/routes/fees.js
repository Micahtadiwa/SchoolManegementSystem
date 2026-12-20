// Fees & Payments API (/api/fees): money a school collects from its students.
// Separate from /api/school-account (a school paying the platform).
// Admins and bursars (FEE_STAFF_ROLES) work with invoices, payments, receipts,
// statements, balances and reports; fee items and structures also need the
// school's "bursars manage fees" setting for bursars; admins alone
// (FEE_APPROVE_ROLES) approve adjustments, reverse payments, cancel issued
// invoices and change fee settings. /me, single invoices, receipts and
// statements are also open to a student's own guardians (and the student when
// the school allows); anyone else gets 404.
import { Router } from 'express';
import {
  FEE_APPROVE_ROLES,
  FEE_STAFF_ROLES,
  adjustmentDecisionSchema,
  adjustmentQuerySchema,
  adjustmentSchema,
  balancesQuerySchema,
  feeDashboardSchema,
  feeItemSchema,
  feeOptionsSchema,
  feeReportSchema,
  feeSettingsSchema,
  feeStructureCopySchema,
  feeStructureSchema,
  idField,
  invoiceGenerateSchema,
  invoiceIssueSchema,
  invoiceQuerySchema,
  invoiceUpdateSchema,
  manualInvoiceSchema,
  paymentQuerySchema,
  paymentSchema,
  feeReasonSchema,
  remindersRunSchema,
  statementQuerySchema,
} from '@smc/shared';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import * as fees from '../services/fees.js';
import * as invoices from '../services/invoices.js';
import * as payments from '../services/feePayments.js';
import * as reports from '../services/feeReports.js';

export const feesRouter = Router();
const param = (req, name, what) => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};
const staff = requireRole(...FEE_STAFF_ROLES);
const approve = requireRole(...FEE_APPROVE_ROLES);
const listQuery = z.object({ academicYearId: z.string().trim().max(30).optional(), termId: z.string().trim().max(30).optional() });

feesRouter.use(requireAuth);

// Families (and staff who are guardians)
feesRouter.get('/me', async (req, res) => res.json(await reports.getMine(req)));

// Options, settings, dashboard
feesRouter.get('/options', staff, async (req, res) => res.json(await fees.getOptions(req, feeOptionsSchema.parse(req.query))));
feesRouter.get('/settings', staff, async (req, res) => res.json(await fees.getFeeSettings(req)));
feesRouter.put('/settings', approve, async (req, res) => res.json(await fees.saveFeeSettings(req, feeSettingsSchema.parse(req.body))));
feesRouter.get('/dashboard', staff, async (req, res) => res.json({ dashboard: await reports.getDashboard(req, feeDashboardSchema.parse(req.query)) }));

// Fee items
feesRouter.get('/items', staff, async (req, res) => res.json(await fees.listFeeItems(req)));
feesRouter.post('/items', staff, async (req, res) => res.status(201).json(await fees.createFeeItem(req, feeItemSchema.parse(req.body))));
feesRouter.put('/items/:id', staff, async (req, res) => res.json(await fees.updateFeeItem(req, param(req, 'id', 'Fee item'), feeItemSchema.parse(req.body))));
feesRouter.delete('/items/:id', staff, async (req, res) => {
  await fees.deleteFeeItem(req, param(req, 'id', 'Fee item'));
  res.status(204).end();
});

// Fee structures
feesRouter.get('/structures', staff, async (req, res) => {
  const q = listQuery.parse(req.query);
  res.json(await fees.listStructures(req, { academicYearId: q.academicYearId || null, termId: q.termId || null }));
});
feesRouter.get('/structures/:id', staff, async (req, res) => res.json(await fees.getStructure(req, param(req, 'id', 'Fee structure'))));
feesRouter.post('/structures', staff, async (req, res) => res.status(201).json(await fees.createStructure(req, feeStructureSchema.parse(req.body))));
feesRouter.put('/structures/:id', staff, async (req, res) => res.json(await fees.updateStructure(req, param(req, 'id', 'Fee structure'), feeStructureSchema.parse(req.body))));
feesRouter.delete('/structures/:id', staff, async (req, res) => {
  await fees.deleteStructure(req, param(req, 'id', 'Fee structure'));
  res.status(204).end();
});
feesRouter.post('/structures/:id/copy', staff, async (req, res) => res.status(201).json(await fees.copyStructure(req, param(req, 'id', 'Fee structure'), feeStructureCopySchema.parse(req.body))));

// Invoices
feesRouter.get('/invoices', staff, async (req, res) => res.json(await invoices.listInvoices(req, invoiceQuerySchema.parse(req.query))));
feesRouter.post('/invoices/generate', staff, async (req, res) => {
  const data = invoiceGenerateSchema.parse(req.body);
  res.status(data.dryRun ? 200 : 201).json(await invoices.generateInvoices(req, data));
});
feesRouter.post('/invoices/issue', staff, async (req, res) => res.json(await invoices.issueInvoices(req, invoiceIssueSchema.parse(req.body))));
feesRouter.post('/invoices', staff, async (req, res) => res.status(201).json(await invoices.createManualInvoice(req, manualInvoiceSchema.parse(req.body))));
feesRouter.get('/invoices/:id', async (req, res) => res.json(await invoices.getInvoice(req, param(req, 'id', 'Invoice'))));
feesRouter.put('/invoices/:id', staff, async (req, res) => res.json(await invoices.updateDraft(req, param(req, 'id', 'Invoice'), invoiceUpdateSchema.parse(req.body))));
feesRouter.delete('/invoices/:id', staff, async (req, res) => {
  await invoices.deleteDraft(req, param(req, 'id', 'Invoice'));
  res.status(204).end();
});
feesRouter.post('/invoices/:id/cancel', approve, async (req, res) => res.json(await invoices.cancelInvoice(req, param(req, 'id', 'Invoice'), feeReasonSchema.parse(req.body))));

// Students: open invoices (to take a payment) and the statement
feesRouter.get('/students/:id/account', staff, async (req, res) => res.json(await invoices.studentAccount(req, param(req, 'id', 'Student'))));
feesRouter.get('/students/:id/statement', async (req, res) => res.json(await reports.getStatement(req, param(req, 'id', 'Student'), statementQuerySchema.parse(req.query))));

// Payments and receipts
feesRouter.get('/payments', staff, async (req, res) => res.json(await payments.listPayments(req, paymentQuerySchema.parse(req.query))));
feesRouter.post('/payments', staff, async (req, res) => res.status(201).json(await payments.recordPayment(req, paymentSchema.parse(req.body))));
feesRouter.get('/payments/:id', async (req, res) => res.json(await payments.getPayment(req, param(req, 'id', 'Receipt'))));
feesRouter.post('/payments/:id/reverse', approve, async (req, res) => res.json(await payments.reversePayment(req, param(req, 'id', 'Payment'), feeReasonSchema.parse(req.body))));

// Balances and reports
feesRouter.get('/balances', staff, async (req, res) => res.json(await reports.getBalances(req, balancesQuerySchema.parse(req.query))));
feesRouter.get('/reports', staff, async (req, res) => res.json({ report: await reports.getReports(req, feeReportSchema.parse(req.query)) }));

// Adjustments
feesRouter.get('/adjustments', staff, async (req, res) => res.json(await payments.listAdjustments(req, adjustmentQuerySchema.parse(req.query))));
feesRouter.post('/adjustments', staff, async (req, res) => res.status(201).json(await payments.createAdjustment(req, adjustmentSchema.parse(req.body))));
feesRouter.post('/adjustments/:id/approve', approve, async (req, res) => res.json(await payments.decideAdjustment(req, param(req, 'id', 'Adjustment'), true, adjustmentDecisionSchema.parse(req.body ?? {}))));
feesRouter.post('/adjustments/:id/reject', approve, async (req, res) => res.json(await payments.decideAdjustment(req, param(req, 'id', 'Adjustment'), false, adjustmentDecisionSchema.parse(req.body ?? {}))));
feesRouter.post('/adjustments/:id/reverse', approve, async (req, res) => res.json(await payments.reverseAdjustment(req, param(req, 'id', 'Adjustment'), feeReasonSchema.parse(req.body))));

// Reminders (dryRun previews)
feesRouter.post('/reminders', staff, async (req, res) => res.json(await reports.reminders(req, remindersRunSchema.parse(req.body ?? {}))));
