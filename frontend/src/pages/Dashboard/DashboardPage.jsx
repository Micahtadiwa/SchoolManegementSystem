import { BookOpen, CalendarDays, CalendarRange, RotateCcw } from 'lucide-react';
import { ROLE_LABELS } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { dashboardService } from '../../services/dashboardService.js';
import { formatDate, formatLongDate, greeting } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Notification from '../../components/common/Notification.jsx';
import SchoolLogo from '../../components/common/SchoolLogo.jsx';
import StatsGrid from './components/StatsGrid.jsx';
import RecentRegistrations from './components/RecentRegistrations.jsx';
import RecentActivities from './components/RecentActivities.jsx';
import AttendanceOverview from './components/AttendanceOverview.jsx';
import UpcomingExams from './components/UpcomingExams.jsx';
import RecentPayments from './components/RecentPayments.jsx';
import Announcements from './components/Announcements.jsx';
import FeeCollection from './components/FeeCollection.jsx';
import MyTeaching from './components/MyTeaching.jsx';
import { ROLE_INTROS, SECTIONS, SECTION_MODULES, canSee } from './dashboardConfig.js';
import styles from './DashboardPage.module.css';

/**
 * The school dashboard. Everything on it belongs to the signed-in user's own
 * school: the API scopes every figure to the school in the token and to what
 * the user's role may see (one request: /api/dashboard).
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const { branding } = useSchool();
  const role = user.role;

  const dash = useAsync(() => dashboardService.get(), `dashboard:${role}`);
  const showRegistrations = canSee(user, SECTIONS.registrations, SECTION_MODULES.registrations);
  const registrations = useAsync(() => (showRegistrations ? dashboardService.getRecentRegistrations() : null), `registrations:${showRegistrations}`);

  const d = dash.data;
  const year = d?.academicYear;
  const term = d?.term;
  /** Props for one section: loading until the dashboard arrives; a failed section shows its own retry. */
  const props = (key) => ({
    data: d?.[key]?.error ? null : d?.[key],
    loading: dash.loading,
    error: dash.error || d?.[key]?.error ? (dash.error ?? new Error('Section failed')) : null,
    onRetry: dash.reload,
  });
  const show = (key) => canSee(user, SECTIONS[key], SECTION_MODULES[key]);

  return (
    <div className={styles.page}>
      {/* Welcome */}
      <section className={styles.welcome}>
        <div className={styles.welcomeText}>
          {branding?.name && (
            <div className={styles.school}>
              <SchoolLogo url={branding.logoUrl} size={40} />
              <span className={styles.schoolName}>{branding.name}</span>
            </div>
          )}
          <p className={styles.date}><CalendarDays size={15} aria-hidden="true" /> {formatLongDate()}</p>
          <h1>{greeting()}, {user.firstName}</h1>
          <p className={styles.intro}>
            {ROLE_INTROS[role]} You're signed in as <strong>{ROLE_LABELS[user.accountRole ?? role]}</strong>
            {branding?.name ? <> at {branding.name}</> : null}.
          </p>
          {(year || term) && (
            <ul className={styles.calendar}>
              {year && <li><CalendarRange size={15} aria-hidden="true" /> Academic year <strong>{year.name}</strong></li>}
              {term && (
                <li>
                  <BookOpen size={15} aria-hidden="true" /> <strong>{term.name}</strong>
                  {term.endDate && <> · ends {formatDate(term.endDate)}</>}
                </li>
              )}
            </ul>
          )}
        </div>
      </section>

      {dash.error && (
        <Notification type="error" title="The dashboard could not be loaded">
          {dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button>
        </Notification>
      )}
      {d && !year && ['admin'].includes(role) && (
        <Notification type="info" title="No active academic year">
          Create a year with its terms and make it active under Classes &amp; Subjects to see classes, attendance and fees here.
        </Notification>
      )}
      {d?.statsFailed && <Notification type="warning">Some figures could not be loaded. <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button></Notification>}

      <StatsGrid stats={d?.stats} loading={dash.loading} />

      <div className={styles.grid}>
        {show('teaching') && <div className={styles.wide}><MyTeaching {...props('teaching')} /></div>}
        {show('fees') && <FeeCollection {...props('fees')} />}
        {show('attendance') && <AttendanceOverview {...props('attendance')} />}
        {show('exams') && <UpcomingExams {...props('exams')} />}
        {showRegistrations && <div className={styles.wide}><RecentRegistrations data={registrations.data} loading={registrations.loading} error={registrations.error} onRetry={registrations.reload} /></div>}
        {show('payments') && <RecentPayments {...props('payments')} />}
        {show('activities') && <RecentActivities {...props('activities')} />}
        {show('announcements') && <Announcements {...props('announcements')} />}
      </div>
    </div>
  );
}
