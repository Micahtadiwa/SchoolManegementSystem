import { Link } from 'react-router';
import DataTable from '../../../components/common/DataTable.jsx';
import { ExamStatusBadge } from './ExamStatusBadge.jsx';
import { rangeLabel } from '../useExamOptions.js';
import styles from './ExaminationTable.module.css';

/** Exams as a table (list and archive search). */
export default function ExaminationTable({ exams, empty = 'No examinations match these filters.', caption = 'Examinations' }) {
  return (
    <DataTable
      caption={caption}
      empty={empty}
      rows={exams}
      columns={[
        {
          key: 'name',
          header: 'Examination',
          primary: true,
          render: (e) => (
            <span className={styles.main}>
              <Link to={`/examinations/${e.id}`} className={styles.link}>{e.name}</Link>
              <span className={styles.small}>{e.typeLabel}</span>
            </span>
          ),
        },
        { key: 'term', header: 'Term', render: (e) => `${e.term.name}, ${e.academicYear.name}` },
        { key: 'dates', header: 'Dates', render: (e) => rangeLabel(e.startDate, e.endDate) },
        { key: 'levels', header: 'Grades', render: (e) => e.levels.map((l) => l.name).join(', ') || '—' },
        { key: 'papers', header: 'Papers', align: 'right', render: (e) => e.papers ?? 0 },
        { key: 'status', header: 'Status', render: (e) => <span className={styles.badges}><ExamStatusBadge exam={e} /></span> },
      ]}
    />
  );
}
