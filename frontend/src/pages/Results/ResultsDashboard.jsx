import { AlertTriangle, Award, BarChart3, CalendarDays, ClipboardList, Download, Percent, RotateCcw, TrendingDown, Users } from 'lucide-react';
import { RESULTS_STATUS_TONES } from '@smc/shared';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';
import { formatNumber } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import { BarList } from './components/Charts.jsx';
import { examOptions, pct, termOptions, useResultsOptions, useUrlFilters, yearOptions } from './useResults.js';
import styles from './Results.module.css';

/** Staff view of /results: figures, subject and class performance, grade distribution, top and bottom students. */
export default function ResultsDashboard() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'subject', 'exam']);
  const opts = useResultsOptions(f.year);
  const o = opts.data;
  const query = { academicYearId: f.year || undefined, termId: f.term || undefined, classId: f.class || undefined, subjectId: f.subject || undefined, examId: f.exam || undefined };
  const dash = useAsync(() => resultsService.dashboard(query), JSON.stringify(query));
  const d = dash.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));

  const filters = o?.years.length > 0 && (
    <div className={styles.filters}>
      <Select label="Academic year" value={f.year || o.yearId || ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', exam: '', class: '' })} />
      <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, exam: '' })} />
      <Select label="Examination" value={f.exam} placeholder="All examinations" options={examOptions(o.exams, f.term)} onChange={(e) => setF({ exam: e.target.value })} />
      <Select label="Class" value={f.class} placeholder="All classes" options={o.classes.map((c) => ({ value: c.id, label: c.name, group: c.levelName }))} onChange={(e) => setF({ class: e.target.value })} />
      <Select label="Subject" value={f.subject} placeholder="All subjects" options={o.subjects.map((s) => ({ value: s.id, label: s.name }))} onChange={(e) => setF({ subject: e.target.value })} />
    </div>
  );

  let body;
  if (dash.loading && !d) body = <LoadingSpinner block label="Loading results…" />;
  else if (dash.error) {
    body = (
      <Notification type="error" title="Results could not be loaded">
        {dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button>
      </Notification>
    );
  } else if (!d?.year) {
    body = <EmptyState icon={CalendarDays} title="No academic year yet">Results belong to examinations of an academic year. An administrator creates years and classes under Classes &amp; Subjects.</EmptyState>;
  } else if (!d.stats.examsConducted) {
    body = (
      <EmptyState icon={ClipboardList} title="No marks entered yet" actions={<Button to="/results/marks" variant="primary">Enter marks</Button>}>
        Once marks are entered for an examination in these filters, the figures, averages and positions appear here.
        {d.canManage && ' Open an examination for marks under Examinations, or create a quick assessment.'}
      </EmptyState>
    );
  } else {
    const s = d.stats;
    body = (
      <>
        {!d.hasScale && (
          <Notification type="warning" title="No grading scale yet">
            Grades and pass rates need your school’s grading scale. {d.canManage ? <Button size="sm" variant="ghost" to="/results/grading">Set up the grading scale</Button> : 'Ask an administrator to set it up.'}
          </Notification>
        )}
        {d.provisional && <Notification type="info">These figures include results that aren’t published yet, so they may still change. Families see published results only.</Notification>}
        <div className={styles.stats}>
          <DashboardCard icon={Users} label="Students with results" value={formatNumber(s.studentsWithResults)} tone="primary" />
          <DashboardCard icon={ClipboardList} label="Examinations" value={formatNumber(s.examsConducted)} note="With marks entered" tone="neutral" to="/results/exams" />
          <DashboardCard icon={BarChart3} label="Average" value={pct(s.average)} note="Of students with complete results" tone="primary" />
          <DashboardCard icon={Award} label="Highest" value={s.highest ? pct(s.highest.average) : '—'} note={s.highest ? `${s.highest.name} · ${s.highest.className}` : 'No complete results yet'} tone="success" />
          <DashboardCard icon={TrendingDown} label="Lowest" value={s.lowest ? pct(s.lowest.average) : '—'} note={s.lowest ? `${s.lowest.name} · ${s.lowest.className}` : '—'} tone="accent" />
          <DashboardCard icon={Percent} label="Pass rate" value={pct(s.passRate)} note={d.hasScale ? 'From the grading scale' : 'Needs a grading scale'} tone="success" />
          <DashboardCard icon={AlertTriangle} label="Incomplete" value={formatNumber(s.incomplete)} note="Students with missing or absent subjects" tone="accent" />
        </div>

        <div className={styles.grid}>
          <Card
            title="Subject averages"
            subtitle="Average percentage of students who sat each subject"
            actions={
              <Button size="sm" variant="ghost" icon={Download} onClick={() => downloadCsv('subject-results.csv', [
                { header: 'Subject', value: (r) => r.name }, { header: 'Average %', value: (r) => r.average }, { header: 'Highest %', value: (r) => r.highest },
                { header: 'Lowest %', value: (r) => r.lowest }, { header: 'Sat', value: (r) => r.sat }, { header: 'Absent', value: (r) => r.absent },
                { header: 'Not entered', value: (r) => r.missing }, { header: 'Pass rate %', value: (r) => r.passRate },
              ], d.subjects)}>CSV</Button>
            }
          >
            <BarList items={d.subjects.map((x) => ({ key: x.id, label: x.name, value: x.average, note: `${x.sat} sat, pass rate ${pct(x.passRate)}` }))} />
          </Card>
          <Card title="Grade distribution" subtitle="Students with complete results, by overall grade">
            <BarList
              items={d.grades.map((g) => ({ key: g.grade, label: `${g.grade}${g.remark ? ` · ${g.remark}` : ''}`, value: g.count, tone: g.isPass ? 'success' : 'error' }))}
              max={Math.max(1, ...d.grades.map((g) => g.count))}
              format={(v) => formatNumber(v)}
              emptyText="Set up a grading scale to see the distribution."
            />
          </Card>
        </div>

        <Card title="Classes" subtitle="One row per examination and class" padded={false}>
          <DataTable
            columns={[
              { key: 'class', header: 'Class', primary: true, render: (r) => <span className={styles.cellMain}><strong>{r.className}</strong><span className={styles.small}>{r.exam}</span></span> },
              { key: 'status', header: 'Results', render: (r) => <Badge tone={RESULTS_STATUS_TONES[r.resultsStatus]}>{r.resultsStatus === 'published' ? 'Published' : 'Provisional'}</Badge> },
              { key: 'avg', header: 'Average', align: 'right', render: (r) => pct(r.average) },
              { key: 'top', header: 'Top student', render: (r) => (r.highest ? `${r.highest.name} (${pct(r.highest.average)})` : '—') },
              { key: 'pass', header: 'Pass rate', align: 'right', render: (r) => pct(r.passRate) },
              { key: 'marks', header: 'Marks entered', align: 'right', render: (r) => `${r.marksEntered} / ${r.marksExpected}` },
              { key: 'inc', header: 'Incomplete', align: 'right', render: (r) => r.incomplete },
              { key: 'open', header: '', render: (r) => <Button size="sm" variant="ghost" to={`/results/exams/${r.examId}?tab=analysis&class=${r.classId}`}>Results sheet</Button> },
            ]}
            rows={d.classes}
          />
        </Card>

        <div className={styles.half}>
          <Card title="Top students" subtitle="Average of complete results in these filters">
            <StudentList rows={d.top} />
          </Card>
          <Card title="Students needing support" subtitle="Lowest averages in these filters">
            <StudentList rows={d.bottom} empty="Shown once more than five students have complete results." />
          </Card>
        </div>
      </>
    );
  }

  return (
    <ResultsPageFrame>
      {filters}
      {body}
    </ResultsPageFrame>
  );
}

function StudentList({ rows, empty = 'No complete results yet.' }) {
  if (!rows?.length) return <p className={styles.muted}>{empty}</p>;
  return (
    <ol className={styles.list}>
      {rows.map((r) => (
        <li key={r.id} className={styles.row}>
          <span className={styles.cellMain}>
            <Button variant="ghost" size="sm" to={`/results/students/${r.id}`}>{r.name}</Button>
            <span className={styles.small}>{r.className}</span>
          </span>
          <strong className={styles.num}>{pct(r.average)}</strong>
        </li>
      ))}
    </ol>
  );
}
