// Notices & Announcements API (/api/notices). Everyone signed in reads the
// notices sent to them (board, details, unread count) and opens their
// attachments by signed link. Publishing needs the school's permission
// (admins always; teachers / bursars when Settings allows it); publishers send
// only to the groups their role may reach and manage only their own notices,
// admins everything. Permissions are checked in services/notices.js.
import { Router } from 'express';
import {
  idField,
  noticeAttachmentSchema,
  noticeBoardQuerySchema,
  noticeManageQuerySchema,
  noticeNotifySchema,
  noticePinSchema,
  noticeReceiptsQuerySchema,
  noticeRecipientSearchSchema,
  noticeRecipientsPreviewSchema,
  noticeSchema,
  noticeSettingsSchema,
  ROLES,
} from '@smc/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { notFound } from '../lib/errors.js';
import { verifyFileToken } from '../lib/fileTokens.js';
import { forSchool } from '../lib/tenant.js';
import * as notices from '../services/notices.js';

export const noticesRouter = Router();
const param = (req, name, what = 'Notice') => {
  const parsed = idField.safeParse(req.params[name]);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
};

// Attachment files: signed link (an <img> or download can't send the bearer token).
// The link is only handed out to the notice's recipients and managers.
noticesRouter.get('/:id/attachments/:attId/file', async (req, res) => {
  const id = param(req, 'id', 'File');
  const attId = param(req, 'attId', 'File');
  const schoolId = verifyFileToken(req.query.token, `notice:${attId}`);
  if (!schoolId) throw notFound('File not found');
  const file = await notices.getAttachmentFile(forSchool(schoolId), id, attId);
  if (!file) throw notFound('File not found');
  res.set({ 'Cache-Control': 'private, max-age=300', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff' });
  if (req.query.download === '1' || (!file.mimeType.startsWith('image/') && file.mimeType !== 'application/pdf')) res.attachment(file.fileName);
  res.type(file.mimeType).send(file.data);
});

noticesRouter.use(requireAuth);

// Everyone: notices sent to me
noticesRouter.get('/board', async (req, res) => res.json(await notices.getBoard(req, noticeBoardQuerySchema.parse(req.query))));
noticesRouter.get('/unread-count', async (req, res) => res.json(await notices.unreadCount(req)));
noticesRouter.get('/options', async (req, res) => res.json(await notices.getOptions(req)));

// Settings (who may publish): admins
noticesRouter.get('/settings', requireRole(ROLES.ADMIN), async (req, res) => res.json(await notices.getSettings(req)));
noticesRouter.put('/settings', requireRole(ROLES.ADMIN), async (req, res) => res.json(await notices.saveSettings(req, noticeSettingsSchema.parse(req.body))));

// Publishers (checked in the service)
noticesRouter.get('/dashboard', async (req, res) => res.json(await notices.getDashboard(req)));
noticesRouter.get('/manage', async (req, res) => res.json(await notices.listManaged(req, noticeManageQuerySchema.parse(req.query))));
noticesRouter.get('/recipients/search', async (req, res) => res.json(await notices.searchRecipients(req, noticeRecipientSearchSchema.parse(req.query))));
noticesRouter.post('/recipients/preview', async (req, res) => res.json(await notices.previewRecipients(req, noticeRecipientsPreviewSchema.parse(req.body))));
noticesRouter.post('/', async (req, res) => res.status(201).json(await notices.saveNotice(req, null, noticeSchema.parse(req.body))));

noticesRouter.get('/:id', async (req, res) => res.json(await notices.getNotice(req, param(req, 'id'))));
noticesRouter.put('/:id', async (req, res) => res.json(await notices.saveNotice(req, param(req, 'id'), noticeSchema.parse(req.body))));
noticesRouter.delete('/:id', async (req, res) => {
  await notices.deleteNotice(req, param(req, 'id'));
  res.status(204).end();
});
noticesRouter.post('/:id/publish', async (req, res) => res.json(await notices.publishNotice(req, param(req, 'id'), noticeNotifySchema.parse(req.body ?? {}))));
noticesRouter.post('/:id/pin', async (req, res) => res.json(await notices.pinNotice(req, param(req, 'id'), noticePinSchema.parse(req.body))));
noticesRouter.post('/:id/archive', async (req, res) => res.json(await notices.archiveNotice(req, param(req, 'id'))));
noticesRouter.post('/:id/restore', async (req, res) => res.json(await notices.restoreNotice(req, param(req, 'id'))));
noticesRouter.get('/:id/receipts', async (req, res) => res.json(await notices.getReceipts(req, param(req, 'id'), noticeReceiptsQuerySchema.parse(req.query))));
noticesRouter.post('/:id/attachments', async (req, res) => res.status(201).json(await notices.addAttachment(req, param(req, 'id'), noticeAttachmentSchema.parse(req.body))));
noticesRouter.delete('/:id/attachments/:attId', async (req, res) => res.json(await notices.removeAttachment(req, param(req, 'id'), param(req, 'attId', 'Attachment'))));
