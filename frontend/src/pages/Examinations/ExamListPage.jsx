import { Download, LayoutGrid, List, Plus, RotateCcw } from 'lucide-react';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import ExaminationCard from './components/ExaminationCard.jsx';
import ExaminationFilters from './components/ExaminationFilters.jsx';
import ExaminationTable from './components/ExaminationTable.jsx';
import { useExamOptions, useUrlFilters } from './useExamOptions.js';
import styles from './Examinations.module.css';

const KEYS = ['q', 'year', 'term', 'type', 'level', 'subject', 'status', 'page', 'view'];

/**
 * /examinations/list (current, not archived) and /examinations/archive
 * (archived exams of any year; old records are never overwritten).
 */
export default function ExamListPage({ archive = false }) {
  const [f, setF] = useUrlFilters(KEYS);
  const q = useDebouncedValue(f.q, 300);
  const opts = useExamOptions(f.year);
  const query = { q, academicYearId: f.year, termId: f.term, type: f.type, levelId: f.level, subjectId: f.subject, status: f.status, page: f.page || 1, archived: archive ? 'archived' : 'active', pageSize: 20 };
  const res = useAsync(() => examService.list(query), JSON.stringify(query));
  const d = res.data;
  const view = f.view || 'table';

  const exportCsv = () =>
    downloadCsv(
      archive ? 'examinations-archive.csv' : 'examinations.csv',
      [
        { header: 'Name', value: (e) => e.name },
        { header: 'Type', value: (e) => e.typeLabel },
        { header: 'Academic year', value: (e) => e.academicYear.name },
        { header: 'Term', value: (e) => e.term.name },
        { header: 'Start', value: (e) => e.startDate },
        { header: 'End', value: (e) => e.endDate },
        { header: 'Grades', value: (e) => e.levels.map((l) => l.name).join('; ') },
        { header: 'Classes', value: (e) => e.classes.map((c) => c.name).join('; ') },
        { header: 'Papers', value: (e) => e.papers },
        { header: 'Status', value: (e) => (e.archivedAt ? `Archived (${e.statusLabel})` : e.statusLabel) },
      ],
      d?.exams ?? [],
    );

  return (
    <ExamPageFrame
      title={archive ? 'Examination archive' : 'Examinations'}
      description={archive ? 'Archived examinations from every year, kept as they were. Search by year, term, type, grade, subject or status.' : undefined}
      actions={d?.canManage && !archive && <Button to="/examinations/new" variant="primary" icon={Plus}>New examination</Button>}
    >
      <ExaminationFilters f={f} setF={setF} options={opts.data} />
      <div className={styles.toolbar}>
        <p className={styles.muted}>{d ? `${d.total} examination${d.total === 1 ? '' : 's'}` : ' '}</p>
        <div className={styles.actions}>
          <SegmentedControl label="View" hideLabel size="sm" value={view} onChange={(v) => setF({ view: v === 'table' ? '' : v })} options={[{ value: 'table', label: 'Table', icon: List }, { value: 'cards', label: 'Cards', icon: LayoutGrid }]} />
          <Button size="sm" icon={Download} onClick={exportCsv} disabled={!d?.exams.length}>Export CSV</Button>
        </div>
      </div>
      {res.error ? (
        <Notification type="error" title="Examinations could not be loaded">
          {res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button>
        </Notification>
      ) : !d ? (
        <LoadingSpinner block label="Loading examinations…" />
      ) : view === 'cards' ? (
        d.exams.length ? <div className={styles.cards}>{d.exams.map((e) => <ExaminationCard key={e.id} exam={e} />)}</div> : <p className={styles.muted}>No examinations match these filters.</p>
      ) : (
        <Card padded={false}>
          <ExaminationTable exams={d.exams} empty={archive ? 'No archived examinations match these filters.' : 'No examinations match these filters.'} />
        </Card>
      )}
      {d && <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={(p) => setF({ page: String(p) })} />}
    </ExamPageFrame>
  );
}
