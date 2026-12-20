import { useParams } from 'react-router';
import { BarChart3, Printer, UserRound } from 'lucide-react';
import { RESULTS_VIEW_ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Select from '../../components/common/Select.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import StudentResultCard from './components/StudentResultCard.jsx';
import { LineChart } from './components/Charts.jsx';
import { termOptions, useUrlFilters, yearOptions } from './useResults.js';
import styles from './Results.module.css';

/** One student's results by year, term and examination, with their trend. */
export default function StudentResultsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const staff = RESULTS_VIEW_ROLES.includes(user?.role);
  const [f, setF] = useUrlFilters(['year', 'term', 'exam']);
  const opts = useAsync(() => (staff ? resultsService.options(f.year || undefined) : null), `${staff}|${f.year}`);
  const o = staff ? opts.data : null;
  const query = { academicYearId: f.year || undefined, termId: f.term || undefined, examId: f.exam || undefined };
  const res = useAsync(() => resultsService.student(id, query), `${id}|${JSON.stringify(query)}`);
  const trend = useAsync(() => (staff ? resultsService.trends({ scope: 'student', studentId: id }) : null), `${id}|${staff}`);
  const d = res.data;
  const year = o?.years.find((y) => y.id === f.year);

  const content = (
    <>
      {o && (
        <div className={`${styles.filters} noPrint`}>
          <Select label="Academic year" value={f.year} placeholder="All years" options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', exam: '' })} />
          <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, exam: '' })} />
          <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button>
        </div>
      )}
      {res.loading && !d ? <LoadingSpinner block label="Loading results…" /> : res.error ? <Notification type="error">{res.error.message}</Notification> : (
        <>
          {staff && trend.data?.points.length > 1 && (
            <Card title="Average over time" subtitle="Published examinations">
              <LineChart title="Student average over time" points={trend.data.points.map((p) => ({ key: p.examId, label: p.exam, sub: p.position ? `position ${p.position} of ${p.positionOf}` : p.term, value: p.average }))} />
            </Card>
          )}
          {d.exams.length ? d.exams.map((e) => <StudentResultCard key={`${e.id}-${e.className}`} exam={e} />) : (
            <EmptyState icon={BarChart3} title="No results yet">{d.family ? 'No published results yet.' : 'No marks have been entered for this student in these filters.'}</EmptyState>
          )}
        </>
      )}
    </>
  );

  const title = d ? d.student.name : 'Student results';
  const description = d ? `Admission no. ${d.student.admissionNumber}${d.student.archived ? ' · left the school' : ''}` : undefined;
  if (!staff) {
    return (
      <div className={styles.stack}>
        <PageHeader icon={UserRound} title={title} description={description} />
        {content}
      </div>
    );
  }
  return <ResultsPageFrame title={title} description={description} actions={d && <Button variant="ghost" to={`/students/${id}`}>Student profile</Button>}>{content}</ResultsPageFrame>;
}
