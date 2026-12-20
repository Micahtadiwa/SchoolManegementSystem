import { ArrowDownRight, ArrowUpRight, LineChart as LineIcon, Minus } from 'lucide-react';
import { EXAM_TYPES, EXAM_TYPE_LABELS } from '@smc/shared';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import ResultsPageFrame from './components/ResultsPageFrame.jsx';
import { BarList, LineChart } from './components/Charts.jsx';
import { pct, useResultsOptions, useUrlFilters } from './useResults.js';
import styles from './Results.module.css';

export function Change({ value }) {
  if (value == null) return <span className={styles.small}>—</span>;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span className={value > 0 ? styles.up : value < 0 ? styles.down : styles.small}>
      <Icon size={14} aria-hidden="true" /> {value > 0 ? '+' : ''}{value} pts
    </span>
  );
}

/** Performance across published examinations, for a class, a grade or a subject. */
export default function TrendsPage() {
  const [f, setF] = useUrlFilters(['scope', 'class', 'level', 'subject', 'type']);
  const scope = f.scope || 'class';
  const opts = useResultsOptions('');
  const o = opts.data;
  const classId = f.class || o?.classes[0]?.id || '';
  const levelId = f.level || o?.levels[0]?.id || '';
  const subjectId = f.subject || o?.subjects[0]?.id || '';
  const query = { scope, classId: scope !== 'level' ? classId : undefined, levelId: scope === 'level' ? levelId : undefined, subjectId: scope === 'subject' ? subjectId : undefined, examType: f.type || undefined };
  const ready = o && (scope === 'level' ? levelId : classId) && (scope !== 'subject' || subjectId);
  const t = useAsync(() => (ready ? resultsService.trends(query) : null), ready ? JSON.stringify(query) : '');
  const d = t.data;

  return (
    <ResultsPageFrame title="Performance trends" description="How averages move from one published examination to the next. Only published results are used.">
      {o && (
        <div className={styles.filters}>
          <SegmentedControl label="Show" options={[{ value: 'class', label: 'Class' }, { value: 'level', label: 'Grade' }, { value: 'subject', label: 'Subject' }]} value={scope} onChange={(v) => setF({ scope: v === 'class' ? '' : v })} />
          {scope !== 'level' && <Select label="Class" value={classId} options={o.classes.map((c) => ({ value: c.id, label: c.name, group: c.levelName }))} onChange={(e) => setF({ class: e.target.value })} />}
          {scope === 'level' && <Select label="Grade" value={levelId} options={o.levels.map((l) => ({ value: l.id, label: l.name }))} onChange={(e) => setF({ level: e.target.value })} />}
          {scope === 'subject' && <Select label="Subject" value={subjectId} options={o.subjects.map((s) => ({ value: s.id, label: s.name }))} onChange={(e) => setF({ subject: e.target.value })} />}
          <Select label="Examination type" value={f.type} placeholder="All types" options={EXAM_TYPES.map((x) => ({ value: x, label: EXAM_TYPE_LABELS[x] }))} onChange={(e) => setF({ type: e.target.value })} />
        </div>
      )}
      {(opts.loading && !o) || (t.loading && !d) ? <LoadingSpinner block label="Loading trends…" /> : opts.error || t.error ? (
        <Notification type="error">{(opts.error || t.error).message}</Notification>
      ) : !ready ? (
        <EmptyState icon={LineIcon} title="Nothing to compare yet">Trends need classes in the current year.</EmptyState>
      ) : d && !d.points.length ? (
        <EmptyState icon={LineIcon} title="No published results yet">Trends appear once results of at least one examination are published for this choice.</EmptyState>
      ) : d && (
        <>
          {d.mixedTypes && <Notification type="info">These points mix examination types (for example weekly tests and end-of-term exams). Choose one type to compare like with like.</Notification>}
          <div className={styles.stats}>
            <DashboardCard icon={LineIcon} label="Latest average" value={pct(d.points[d.points.length - 1].average)} note={d.points[d.points.length - 1].exam} tone="primary" />
            <DashboardCard icon={d.change >= 0 ? ArrowUpRight : ArrowDownRight} label="Change since previous" value={d.change == null ? '—' : `${d.change > 0 ? '+' : ''}${d.change} pts`} note={d.change == null ? 'Needs two examinations' : d.change >= 0 ? 'Improving' : 'Declining'} tone={d.change == null ? 'neutral' : d.change >= 0 ? 'success' : 'accent'} />
            <DashboardCard icon={ArrowUpRight} label="Strongest subject" value={d.strong[0]?.name ?? '—'} note={d.strong[0] ? pct(d.strong[0].average) : ''} tone="success" />
            <DashboardCard icon={ArrowDownRight} label="Needs most support" value={d.support[0]?.name ?? '—'} note={d.support[0] ? pct(d.support[0].average) : 'Shown with four or more subjects'} tone="accent" />
          </div>
          <Card title="Average over time" subtitle="Average percentage per published examination">
            <LineChart title="Average over time" points={d.points.map((p) => ({ key: p.examId, label: p.exam, sub: `${p.term}, ${p.year}`, value: p.average }))} />
          </Card>
          <div className={styles.grid}>
            <Card title="Subjects" subtitle="Average across these examinations and the change at the latest one" padded={false}>
              <DataTable
                columns={[
                  { key: 'name', header: 'Subject', primary: true, render: (s) => s.name },
                  { key: 'avg', header: 'Average', align: 'right', render: (s) => pct(s.average) },
                  { key: 'latest', header: 'Latest', align: 'right', render: (s) => pct(s.latest) },
                  { key: 'change', header: 'Change', align: 'right', render: (s) => <Change value={s.change} /> },
                ]}
                rows={d.subjects}
              />
            </Card>
            <Card title="Subject averages">
              <BarList items={d.subjects.map((s) => ({ key: s.id, label: s.name, value: s.average }))} />
            </Card>
          </div>
        </>
      )}
    </ResultsPageFrame>
  );
}
