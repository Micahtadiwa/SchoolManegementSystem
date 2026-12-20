// Notices & Announcements: who may publish, recipient groups, labels and the
// zod schemas for every request. Visibility and permissions are checked by the
// API; these are shared so the web and mobile apps show the same rules.
import { z } from 'zod';
import { ALL_ROLES, ROLES } from './roles.js';
import { blankToNull, idField, optionalText, requiredText } from './fields.js';

const { ADMIN, BURSAR, TEACHER } = ROLES;

/** Roles that can ever publish (web routes for publisher pages; the API checks the school setting). */
export const NOTICE_STAFF_ROLES = Object.freeze([ADMIN, TEACHER, BURSAR]);
/** Roles an administrator may allow to publish (admins always can). */
export const NOTICE_PUBLISHER_ROLE_OPTIONS = Object.freeze([TEACHER, BURSAR]);
export const DEFAULT_NOTICE_SETTINGS = Object.freeze({
  /**
   * Teachers publish by default: to the students and parents of the classes
   * they teach (and to staff). Bursars only when an administrator allows it.
   * A school that saved its own choice keeps it.
   */
  publisherRoles: Object.freeze([TEACHER]),
});
export const canPublishNotices = (role, settings = DEFAULT_NOTICE_SETTINGS) => role === ADMIN || (settings.publisherRoles ?? []).includes(role);

export const NOTICE_CATEGORIES = Object.freeze(['general', 'academic', 'examination', 'fees', 'events', 'meetings', 'emergency', 'other']);
export const NOTICE_CATEGORY_LABELS = Object.freeze({
  general: 'General notice', academic: 'Academic announcement', examination: 'Examination notice', fees: 'Fees and payments',
  events: 'Events and activities', meetings: 'Meetings', emergency: 'Emergency notice', other: 'Other',
});
export const NOTICE_PRIORITIES = Object.freeze(['normal', 'important', 'urgent']);
export const NOTICE_PRIORITY_LABELS = Object.freeze({ normal: 'Normal', important: 'Important', urgent: 'Urgent' });
export const NOTICE_PRIORITY_TONES = Object.freeze({ normal: 'neutral', important: 'accent', urgent: 'error' });

/** Shown statuses: draft, scheduled, published, expired (worked out), archived. */
export const NOTICE_STATUSES = Object.freeze(['draft', 'scheduled', 'published', 'expired', 'archived']);
export const NOTICE_STATUS_LABELS = Object.freeze({ draft: 'Draft', scheduled: 'Scheduled', published: 'Published', expired: 'Expired', archived: 'Archived' });
export const NOTICE_STATUS_TONES = Object.freeze({ draft: 'neutral', scheduled: 'primary', published: 'success', expired: 'neutral', archived: 'neutral' });

/** Shown status of a notice row ({ status, publishedAt, expiresAt }) at `now`. */
export function noticeDisplayStatus(n, now = new Date()) {
  if (n.status === 'archived') return 'archived';
  if (n.status === 'draft') return 'draft';
  const t = now.getTime();
  if (n.publishedAt && new Date(n.publishedAt).getTime() > t) return 'scheduled';
  if (n.expiresAt && new Date(n.expiresAt).getTime() <= t) return 'expired';
  return 'published';
}

export const NOTICE_TARGET_KINDS = Object.freeze(['everyone', 'staff', 'parents', 'students', 'level', 'class', 'student', 'guardian', 'staff_member', 'role', 'user']);
export const NOTICE_TARGET_LABELS = Object.freeze({
  everyone: 'Everyone in the school', staff: 'All teachers and staff', parents: 'All parents', students: 'All students',
  level: 'Grade', class: 'Class', student: 'Student', guardian: 'Parent', staff_member: 'Staff member',
  role: 'Everyone with the role', user: 'Person',
});
/** Groups each role may send to. Teachers: only classes they teach (and those students / parents), staff roles and staff accounts. */
export const NOTICE_TARGETS_BY_ROLE = Object.freeze({
  [ADMIN]: NOTICE_TARGET_KINDS,
  [TEACHER]: Object.freeze(['staff', 'class', 'student', 'guardian', 'staff_member', 'role', 'user']),
  [BURSAR]: Object.freeze(['staff', 'parents', 'students', 'student', 'guardian', 'staff_member', 'role', 'user']),
});
/**
 * Roles a publisher may send to as a whole group (kind role) or pick accounts
 * of (kind user). Admins: any role; bursars: staff roles, parents and students
 * (they already reach all families); teachers: staff roles only (families of
 * their classes go through class / student / parent).
 */
export function noticeRolesFor(publisherBaseRole) {
  if (publisherBaseRole === ADMIN || publisherBaseRole === BURSAR) return ALL_ROLES;
  // Teachers: whole staff roles; student / parent accounts only one by one, of children they teach (checked by the API).
  if (publisherBaseRole === TEACHER) return ALL_ROLES.filter((r) => r !== ROLES.PARENT && r !== ROLES.STUDENT);
  return [];
}

// Attachments: kept in the database like student documents, so sizes stay modest.
export const NOTICE_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const NOTICE_ATTACHMENTS_MAX = 10;
export const NOTICE_ATTACHMENT_TYPES = Object.freeze({
  'application/pdf': { ext: ['pdf'], label: 'PDF' },
  'application/msword': { ext: ['doc'], label: 'Word' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: ['docx'], label: 'Word' },
  'application/vnd.ms-excel': { ext: ['xls'], label: 'Excel' },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: ['xlsx'], label: 'Excel' },
  'application/vnd.ms-powerpoint': { ext: ['ppt'], label: 'PowerPoint' },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { ext: ['pptx'], label: 'PowerPoint' },
  'text/plain': { ext: ['txt'], label: 'Text' },
  'text/csv': { ext: ['csv'], label: 'CSV' },
  'image/png': { ext: ['png'], label: 'Image', image: true },
  'image/jpeg': { ext: ['jpg', 'jpeg'], label: 'Image', image: true },
  'image/webp': { ext: ['webp'], label: 'Image', image: true },
});
export const NOTICE_ATTACHMENT_ACCEPT = Object.values(NOTICE_ATTACHMENT_TYPES).flatMap((t) => t.ext.map((e) => `.${e}`)).join(',');
/** The MIME type for a file name by its extension (browsers often send "" for .docx etc.). */
export function noticeMimeForName(name) {
  const ext = String(name).split('.').pop()?.toLowerCase();
  return Object.entries(NOTICE_ATTACHMENT_TYPES).find(([, t]) => t.ext.includes(ext))?.[0] ?? null;
}
/** "1.2 MB" / "340 KB" */
export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Plain-text preview of a message (the editor uses **bold**, _italic_, "- " lists and links). */
export function noticePreview(body, max = 220) {
  const text = String(body ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\W)_(.+?)_(?=\W|$)/g, '$1$2').replace(/^\s*[-*]\s+/gm, '• ').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const optionalQuery = (schema) => z.preprocess(blankToNull, schema.nullable()).optional().default(null);
const optionalDateTime = (label) =>
  z.preprocess(blankToNull, z.coerce.date({ error: `${label}: use a date and time` }).nullable()).optional().default(null);

export const noticeSettingsSchema = z.object({
  publisherRoles: z.array(z.enum(NOTICE_PUBLISHER_ROLE_OPTIONS)).max(NOTICE_PUBLISHER_ROLE_OPTIONS.length).optional().default([]),
});

export const noticeTargetSchema = z
  .object({
    kind: z.enum(NOTICE_TARGET_KINDS, { error: 'Choose who receives it' }),
    levelId: z.preprocess(blankToNull, z.coerce.number().int().positive().nullable()).optional().default(null),
    classId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
    studentId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
    guardianId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
    staffId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
    /** kind role: the account role (e.g. principal). */
    userRole: z.preprocess(blankToNull, z.enum(ALL_ROLES, { error: 'Choose a role' }).nullable()).optional().default(null),
    /** kind user: one sign-in account. */
    userId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
    /** Grades / classes: send to the students and / or their parents. */
    includeStudents: z.boolean().optional().default(true),
    includeParents: z.boolean().optional().default(true),
  })
  .superRefine((t, ctx) => {
    const need = { level: 'levelId', class: 'classId', student: 'studentId', guardian: 'guardianId', staff_member: 'staffId', role: 'userRole', user: 'userId' }[t.kind];
    if (need && !t[need]) ctx.addIssue({ code: 'custom', path: [need], message: 'Choose who' });
    for (const f of ['levelId', 'classId', 'studentId', 'guardianId', 'staffId', 'userRole', 'userId']) if (f !== need) t[f] = null;
    if ((t.kind === 'level' || t.kind === 'class') && !t.includeStudents && !t.includeParents) ctx.addIssue({ code: 'custom', path: ['includeStudents'], message: 'Choose students, parents or both' });
  });

export const NOTICE_SAVE_MODES = Object.freeze(['draft', 'publish']);
export const noticeSchema = z
  .object({
    title: requiredText('Title', 200),
    body: requiredText('Message', 10000),
    category: z.enum(NOTICE_CATEGORIES).optional().default('general'),
    priority: z.enum(NOTICE_PRIORITIES).optional().default('normal'),
    publisherName: optionalText(100),
    /** Publication time; in the future = scheduled. Empty = now (when publishing). */
    publishedAt: optionalDateTime('Publication date'),
    expiresAt: optionalDateTime('Expiry date'),
    isPinned: z.boolean().optional().default(false),
    targets: z.array(noticeTargetSchema).max(200, 'Up to 200 recipient groups').optional().default([]),
    /** draft = save only; publish = publish now or schedule for publishedAt. */
    mode: z.enum(NOTICE_SAVE_MODES).optional().default('draft'),
    /** Publishing for the first time: notify recipients (default yes). Editing a published notice: notify again only when true. */
    notify: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'publish' && !v.targets.length) ctx.addIssue({ code: 'custom', path: ['targets'], message: 'Choose who receives it' });
    if (v.expiresAt && v.expiresAt <= (v.publishedAt ?? new Date())) ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: 'Must be after the publication date' });
    const seen = new Set();
    v.targets.forEach((t, i) => {
      const k = `${t.kind}|${t.levelId ?? ''}|${t.classId ?? ''}|${t.studentId ?? ''}|${t.guardianId ?? ''}|${t.staffId ?? ''}|${t.userRole ?? ''}|${t.userId ?? ''}`;
      if (seen.has(k)) ctx.addIssue({ code: 'custom', path: ['targets', i, 'kind'], message: 'Already chosen' });
      seen.add(k);
    });
  });

export const noticeRecipientsPreviewSchema = z.object({ targets: z.array(noticeTargetSchema).max(200).optional().default([]) });
export const noticePinSchema = z.object({ pinned: z.boolean() });
export const noticeNotifySchema = z.object({ notify: z.boolean().optional().default(true) });

const NOTICE_ATTACHMENT_DATA_URL = /^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/i;
export const noticeAttachmentSchema = z.object({
  fileName: requiredText('File name', 200).refine((n) => noticeMimeForName(n), 'This type of file is not allowed (PDF, Word, Excel, PowerPoint, text, CSV or images)'),
  dataUrl: z
    .string({ error: 'Choose a file' })
    .regex(NOTICE_ATTACHMENT_DATA_URL, 'Choose a file')
    .max(Math.ceil((NOTICE_ATTACHMENT_MAX_BYTES * 4) / 3) + 200, `The file is too large (max ${NOTICE_ATTACHMENT_MAX_BYTES / 1024 / 1024} MB)`),
});

export const NOTICE_BOARD_STATES = Object.freeze(['all', 'unread', 'read']);
export const noticeBoardQuerySchema = z.object({
  q: optionalQuery(z.string().trim().max(100)),
  category: optionalQuery(z.enum(NOTICE_CATEGORIES)),
  priority: optionalQuery(z.enum(NOTICE_PRIORITIES)),
  state: z.preprocess(blankToNull, z.enum(NOTICE_BOARD_STATES).nullable()).optional().default(null),
  from: optionalQuery(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date')),
  to: optionalQuery(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date')),
  /** Expired notices are left out unless asked for. */
  includeExpired: z.preprocess((v) => v === 'true' || v === true, z.boolean()).optional().default(false),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export const noticeManageQuerySchema = z.object({
  q: optionalQuery(z.string().trim().max(100)),
  status: optionalQuery(z.enum(NOTICE_STATUSES)),
  category: optionalQuery(z.enum(NOTICE_CATEGORIES)),
  priority: optionalQuery(z.enum(NOTICE_PRIORITIES)),
  /** Admins: only their own notices when true. */
  mine: z.preprocess((v) => v === 'true' || v === true, z.boolean()).optional().default(false),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export const NOTICE_RECEIPT_STATES = Object.freeze(['all', 'read', 'unread']);
export const noticeReceiptsQuerySchema = z.object({
  role: optionalQuery(z.enum(Object.values(ROLES))),
  levelId: optionalQuery(z.coerce.number().int().positive()),
  classId: optionalQuery(idField),
  state: z.preprocess(blankToNull, z.enum(NOTICE_RECEIPT_STATES).nullable()).optional().default(null),
  q: optionalQuery(z.string().trim().max(100)),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(100),
});

export const NOTICE_SEARCH_KINDS = Object.freeze(['student', 'guardian', 'staff_member', 'user']);
export const noticeRecipientSearchSchema = z.object({
  kind: z.enum(NOTICE_SEARCH_KINDS),
  q: z.string().trim().min(2, 'Type at least 2 letters').max(100),
  /** kind user: only accounts with this role. */
  role: z.preprocess(blankToNull, z.enum(ALL_ROLES).nullable()).optional().default(null),
});
