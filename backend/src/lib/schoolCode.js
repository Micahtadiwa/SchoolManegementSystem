import { formatSchoolCode, schoolCodeNumber, schoolCodePrefix } from '@smc/shared';

/**
 * The next free sign-in code for a school called `name`: the first two letters
 * of the name plus the next number for that prefix ("hi01", "hi02", ...).
 * Pass the transaction client so the check and the insert happen together.
 * Two registrations can still pick the same number at the same moment; the
 * unique index on School.code rejects one, and the caller retries
 * (see isSchoolCodeClash).
 */
export async function nextSchoolCode(db, name) {
  const prefix = schoolCodePrefix(name);
  const rows = await db.school.findMany({
    where: { code: { startsWith: prefix } },
    select: { code: true },
  });
  const highest = rows.reduce((max, { code }) => Math.max(max, schoolCodeNumber(code, prefix) ?? 0), 0);
  return formatSchoolCode(prefix, highest + 1);
}

/** True when a Prisma error is a clash on School.code (another school just took the code). */
export function isSchoolCodeClash(err) {
  if (err?.code !== 'P2002') return false;
  const target = err.meta?.target;
  return Array.isArray(target) ? target.includes('code') : String(target ?? '').includes('code');
}
