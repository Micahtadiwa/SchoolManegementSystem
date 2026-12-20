import { CalendarCheck, RotateCcw } from 'lucide-react';
import { attendanceService } from '../../services/attendanceService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import AttendanceStatusBadge from './components/AttendanceStatusBadge.jsx';
import { rateText } from './useAttendanceOptions.js';
import styles from './Attendance.module.css';

/** /attendance for parents (their linked children) and students (themselves). */
export default function MyAttendance() {
  const { data, error, loading, reload } = useAsync(() => attendanceService.mine());

  let body;
  if (loading && !data) body = <LoadingSpinner block label="Loading attendance…" />;
  else if (error) {
    body = (
      <Notification type="error" title="Attendance could not be loaded">
        {error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reload}>Try again</Button>
      </Notification>
    );
  } else if (!data.children.length) {
    body = (
      <EmptyState icon={CalendarCheck} title={data.isStudent ? 'No attendance yet' : 'No children linked to your account'}>
        {data.isStudent ? 'Your attendance appears here once your class register has been taken.' : 'Ask the school office to link your children to your parent account.'}
      </EmptyState>
    );
  } else {
    body = (
      <div className={styles.cards}>
        {data.children.map(({ student, summary, recent }) => (
          <Card
            key={student.id}
            title={student.isSelf ? 'My attendance' : student.name}
            subtitle={[student.className, data.year?.name].filter(Boolean).join(' · ')}
            actions={<Button size="sm" to={`/attendance/students/${student.id}`}>Full history</Button>}
          >
            <div className={styles.stack}>
              <dl className={styles.miniStats}>
                <div><dt>Attendance</dt><dd>{rateText(summary.rate)}</dd></div>
                <div><dt>Present</dt><dd>{summary.present}</dd></div>
                <div><dt>Absent</dt><dd>{summary.absent}</dd></div>
                <div><dt>Late</dt><dd>{summary.late}</dd></div>
                <div><dt>Excused</dt><dd>{summary.excused}</dd></div>
              </dl>
              {recent.length ? (
                <ul className={styles.list} aria-label="Recent days">
                  {recent.map((r) => (
                    <li key={r.id} className={styles.row}>
                      <span className={styles.rowMain}>
                        <span>{formatDate(r.date)}</span>
                        {(r.remark || r.arrivalTime) && <span className={styles.small}>{[r.arrivalTime && `Arrived ${r.arrivalTime}`, r.remark].filter(Boolean).join(' · ')}</span>}
                      </span>
                      <AttendanceStatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>No attendance recorded this year yet.</p>
              )}
            </div>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      <PageHeader
        icon={CalendarCheck}
        title={data?.isStudent && data.children.length === 1 ? 'My attendance' : 'Attendance'}
        description={data?.isStudent ? 'Your attendance this academic year.' : "Your children's attendance this academic year. You are notified in the app when a child is marked absent."}
      />
      {body}
    </div>
  );
}
