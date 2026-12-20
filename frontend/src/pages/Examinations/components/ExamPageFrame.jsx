import { FilePenLine } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader.jsx';
import ExamNav from './ExamNav.jsx';
import styles from './ExamPageFrame.module.css';

/** Header and section links shared by the staff Examinations pages. */
export default function ExamPageFrame({ title = 'Examinations', description, actions, nav = true, children }) {
  return (
    <div className={styles.page}>
      <PageHeader
        icon={FilePenLine}
        title={title}
        description={description ?? 'Plan tests and exams, prepare papers, build the timetable and publish it to parents and students.'}
        actions={actions && <div className={styles.actions}>{actions}</div>}
      />
      {nav && <ExamNav />}
      {children}
    </div>
  );
}
