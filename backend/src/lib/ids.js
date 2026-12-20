import { randomBytes } from 'node:crypto';

/**
 * A new row id, made in the API so related rows can be written in one batch
 * transaction. 25 characters like Prisma's cuid (ActivityLog.entityId is VarChar(30)).
 */
export function newId() {
  return `c${Date.now().toString(36)}${randomBytes(8).toString('hex')}`;
}
