import { config } from './config.js';
import { createApp } from './app.js';
import { connectDatabase, prisma } from './db.js';
import { startFeeReminders } from './lib/feeReminderScheduler.js';
import { startNoticeScheduler } from './lib/noticeScheduler.js';

const app = createApp();

if (await connectDatabase()) console.log('Connected to the database.');

const server = app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}/api`);
});
const stopReminders = startFeeReminders();
const stopNotices = startNoticeScheduler();

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close();
  stopReminders();
  stopNotices();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
