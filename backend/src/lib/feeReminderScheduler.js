// Automatic fee reminders: once an hour, for each operating school that switched
// on "Send reminders automatically", send the due-soon / overdue reminders that
// are due. Each reminder has a notification key, so running often (or on several
// servers) never sends one twice. Started by server.js only (not in tests).
import { prisma } from '../db.js';
import { forSchool } from './tenant.js';
import { loadFeeSettings } from '../services/feeCommon.js';
import { runReminders } from '../services/feeReports.js';

const HOUR = 60 * 60 * 1000;

export async function sendDueFeeReminders() {
  // Platform-level loop on purpose (unscoped prisma); each school's work goes through forSchool.
  const schools = await prisma.schoolSettings.findMany({
    where: { fees: { path: ['autoReminders'], equals: true }, school: { status: 'active', approvalStatus: 'approved' } },
    select: { schoolId: true },
  });
  for (const { schoolId } of schools) {
    try {
      const db = forSchool(schoolId);
      const settings = await loadFeeSettings(db);
      if (settings.remindersEnabled && settings.autoReminders) await runReminders(db, settings, { kinds: ['due_soon', 'overdue'], dryRun: false });
    } catch (err) {
      console.error('Fee reminders failed for a school', err?.code ?? err?.message);
    }
  }
}

export function startFeeReminders() {
  if (process.env.NODE_ENV === 'test' || process.env.FEE_REMINDERS === 'off') return () => {};
  const run = () => sendDueFeeReminders().catch((err) => console.error('Fee reminders failed', err?.code ?? err?.message));
  const first = setTimeout(run, 60 * 1000);
  const timer = setInterval(run, HOUR);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
