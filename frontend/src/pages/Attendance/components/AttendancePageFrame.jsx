import { ClipboardCheck } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader.jsx';
import AttendanceNav from './AttendanceNav.jsx';
import styles from './AttendancePageFrame.module.css';

/** Header and section links shared by the staff Attendance pages. */
export default function AttendancePageFrame({ title = 'Attendance Management', description, actions, nav = true, children }) {
  return (
    <div className={styles.page}>
      <PageHeader
        icon={ClipboardCheck}
        title={title}
        description={description ?? 'Daily class registers, absences and late arrivals, and attendance reports.'}
        actions={actions && <div className={styles.actions}>{actions}</div>}
      />
      {nav && <AttendanceNav />}
      {children}
    </div>
  );
}
