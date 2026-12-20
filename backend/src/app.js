import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { settingsRouter } from './routes/settings.js';
import { registrationRouter } from './routes/registration.js';
import { schoolAccountRouter } from './routes/schoolAccount.js';
import { platformRouter } from './routes/platform.js';
import { superAdminRouter } from './routes/superAdmin.js';
import { publicRouter } from './routes/public.js';
import { studentsRouter } from './routes/students.js';
import { guardiansRouter } from './routes/guardians.js';
import { myChildrenRouter } from './routes/myChildren.js';
import { dashboardRouter } from './routes/dashboard.js';
import { staffRouter } from './routes/staff.js';
import { subjectsRouter } from './routes/subjects.js';
import { academicsRouter } from './routes/academics.js';
import { attendanceRouter } from './routes/attendance.js';
import { notificationsRouter } from './routes/notifications.js';
import { examsRouter } from './routes/exams.js';
import { resultsRouter } from './routes/results.js';
import { reportCardsRouter } from './routes/reportCards.js';
import { timetableRouter } from './routes/timetable.js';
import { feesRouter } from './routes/fees.js';
import { noticesRouter } from './routes/notices.js';
import { passwordResetsRouter } from './routes/passwordResets.js';
import { userAccountsRouter } from './routes/userAccounts.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const LOCALHOST_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Origins in CORS_ORIGIN are always allowed; outside production any localhost port is too. */
function isAllowedOrigin(origin, callback) {
  if (!origin) return callback(null, true);
  if (config.corsOrigins.includes(origin)) return callback(null, true);
  if (!config.isProd && LOCALHOST_ORIGIN.test(origin)) return callback(null, true);
  callback(null, false);
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  // Browsers only; the mobile app sends no Origin header and is not affected by CORS.
  app.use(cors({ origin: isAllowedOrigin }));
  // Settings may carry branding images (data URLs, a few hundred KB each);
  // everything else stays small. The first parser to run wins.
  app.use('/api/settings', express.json({ limit: '3mb' }));
  // Student photos (≤ 200 KB) and documents (≤ 2 MB) arrive as data URLs.
  app.use('/api/students', express.json({ limit: '3mb' }));
  // Staff photos (≤ 200 KB) and documents (≤ 2 MB) arrive as data URLs.
  app.use('/api/staff', express.json({ limit: '3mb' }));
  // Exam paper documents (PDF / images up to 2 MB, sent as data URLs).
  app.use('/api/exams', express.json({ limit: '3mb' }));
  // Notice attachments arrive one file per request (max 5 MB, base64).
  app.use('/api/notices', express.json({ limit: '7mb' }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/health', healthRouter);
  // Super admin's private dashboard: answers 404 to everyone else (see routes/superAdmin.js).
  app.use('/api/superadmin', superAdminRouter);
  app.use('/api/auth', authRouter);
  // Public: plans + school self-registration.
  app.use('/api', registrationRouter);
  // Public: a school's sign-in page branding and branding images, by school code.
  app.use('/api/public', publicRouter);
  // School users (scoped to their own school by requireAuth / requireSchoolAccount).
  app.use('/api/settings', settingsRouter);
  app.use('/api/school-account', schoolAccountRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/subjects', subjectsRouter);
  app.use('/api/academics', academicsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/exams', examsRouter);
  app.use('/api/results', resultsRouter);
  app.use('/api/report-cards', reportCardsRouter);
  app.use('/api/timetable', timetableRouter);
  app.use('/api/fees', feesRouter);
  app.use('/api/notices', noticesRouter);
  app.use('/api/password-resets', passwordResetsRouter);
  app.use('/api/user-accounts', userAccountsRouter);
  app.use('/api/guardians', guardiansRouter);
  app.use('/api/my-children', myChildrenRouter);
  app.use('/api/dashboard', dashboardRouter);
  // Platform administrators only (separate sign-in and token audience).
  app.use('/api/platform', platformRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
