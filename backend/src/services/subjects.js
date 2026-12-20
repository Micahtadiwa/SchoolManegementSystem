// Subjects of the school (the existing Subject table). A small list kept here
// so teachers can be given subjects before the Classes & Subjects module
// exists; that module should take this over rather than duplicate it.
import { SUGGESTED_SUBJECTS } from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';

const SELECT = {
  id: true, name: true, code: true, phase: true, isActive: true,
  _count: { select: { classSubjects: { where: { teacherId: { not: null } } } } },
};
const toSubject = (s) => ({ id: s.id, name: s.name, code: s.code, phase: s.phase, isActive: s.isActive, assignedCount: s._count.classSubjects });

function uniqueError(err) {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? '');
  if (target.includes('code')) return conflict('ALREADY_EXISTS', 'Another subject already uses that code', { fields: ['code'] });
  return conflict('ALREADY_EXISTS', 'A subject with that name already exists', { fields: ['name'] });
}

const log = (db, user, action, id, summary) => db.activityLog.create({ data: { actorId: user.id, action, entity: 'subject', entityId: id, summary } });

/** Names are unique per school regardless of case; codes are stored upper-case. */
async function checkSubjectName(db, name, exceptId = null) {
  const clash = await db.subject.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw conflict('ALREADY_EXISTS', 'A subject with that name already exists', { fields: ['name'] });
}

export async function listSubjects(req) {
  const rows = await req.db.subject.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], select: SELECT });
  return rows.map(toSubject);
}

export async function createSubject(req, data) {
  const { db, user } = req;
  await checkSubjectName(db, data.name);
  const id = newId();
  try {
    const [subject] = await db.$transaction([
      db.subject.create({ data: { id, ...data }, select: SELECT }),
      log(db, user, 'subject.created', id, `Added the subject ${data.name} (${data.code})`),
    ]);
    return toSubject(subject);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
}

export async function updateSubject(req, id, data) {
  const { db, schoolId, user } = req;
  const current = await db.subject.findFirst({ where: { id }, select: { id: true } });
  if (!current) throw notFound('Subject not found');
  await checkSubjectName(db, data.name, id);
  try {
    const [subject] = await db.$transaction([
      db.subject.update({ where: { schoolId_id: { schoolId, id } }, data, select: SELECT }),
      log(db, user, 'subject.updated', id, `Updated the subject ${data.name} (${data.code})`),
    ]);
    return toSubject(subject);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
}

/** Adds the suggested subjects the school doesn't have yet (same name or code = skipped). */
export async function addSuggestedSubjects(req) {
  const { db, user } = req;
  const existing = await db.subject.findMany({ select: { name: true, code: true } });
  const names = new Set(existing.map((s) => s.name.toLowerCase()));
  const codes = new Set(existing.map((s) => s.code));
  const fresh = SUGGESTED_SUBJECTS.filter((s) => !names.has(s.name.toLowerCase()) && !codes.has(s.code));
  const result = await db.subject.createMany({ data: fresh.map((s) => ({ id: newId(), ...s })), skipDuplicates: true });
  if (result.count) await log(db, user, 'subject.created', user.id, `Added ${result.count} suggested subjects`);
  return listSubjects(req);
}
