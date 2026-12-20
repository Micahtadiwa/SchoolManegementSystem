// Scheduled notices: every minute, publish the notices whose publication time has
// come (refresh recipients, notify once). A notice is already visible from its
// publication time even if this runs late; claiming it with a status update means
// two servers never publish it twice. Started by server.js only (not in tests).
import { prisma } from '../db.js';
import { forSchool } from './tenant.js';
import { publishDueNotices } from '../services/notices.js';

export async function publishScheduledNotices() {
  // Platform-level loop on purpose (unscoped prisma); each school's work goes through forSchool.
  const due = await prisma.notice.findMany({
    where: { status: 'scheduled', publishedAt: { lte: new Date() }, school: { status: 'active', approvalStatus: 'approved' } },
    distinct: ['schoolId'],
    select: { schoolId: true },
  });
  for (const { schoolId } of due) {
    try {
      await publishDueNotices(forSchool(schoolId));
    } catch (err) {
      console.error('Scheduled notices failed for a school', err?.code ?? err?.message);
    }
  }
}

export function startNoticeScheduler() {
  if (process.env.NODE_ENV === 'test' || process.env.NOTICE_SCHEDULER === 'off') return () => {};
  const run = () => publishScheduledNotices().catch((err) => console.error('Scheduled notices failed', err?.code ?? err?.message));
  const timer = setInterval(run, 60 * 1000);
  const first = setTimeout(run, 15 * 1000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
