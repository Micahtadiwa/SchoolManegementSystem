import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, History, RotateCcw } from 'lucide-react';
import { PROMOTION_OUTCOMES, PROMOTION_OUTCOME_LABELS } from '@smc/shared';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { formatDateTime } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import Select from '../../components/common/Select.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import SearchAndFilter from './components/SearchAndFilter.jsx';
import { useAcademicOptions, yearLabel } from './useAcademicOptions.js';
import styles from './Classes.module.css';

const TONE = { promoted: 'success', repeated: 'accent', graduated: 'primary', transferred: 'neutral', withdrawn: 'neutral' };

/** Every confirmed promotion decision (read-only history), with the batches they were confirmed in. */
export default function PromotionHistoryPage() {
  const { options } = useAcademicOptions();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const [fromYearId, setFromYearId] = useState('');
  const [outcome, setOutcome] = useState('');
  const [page, setPage] = useState(1);
  const query = useMemo(() => ({ q, fromYearId, outcome, page, pageSize: 50 }), [q, fromYearId, outcome, page]);
  const { data, error, loading, reload } = useAsync(() => academicService.promotionHistory(query), JSON.stringify(query));
  const yearName = (id) => options?.years.find((y) => y.id === id)?.name ?? '';

  const columns = [
    { key: 'student', header: 'Student', primary: true, render: (r) => <span className={styles.rowMain}><Link to={`/students/${r.student.id}`}>{r.student.name}</Link><span className={styles.small}>{r.student.admissionNumber}</span></span> },
    { key: 'from', header: 'From', render: (r) => <span className={styles.rowMain}><span>{r.fromClass.name}</span><span className={styles.small}>{r.fromYear.name}</span></span> },
    { key: 'outcome', header: 'Outcome', render: (r) => <Badge tone={TONE[r.outcome]}>{PROMOTION_OUTCOME_LABELS[r.outcome]}</Badge> },
    { key: 'to', header: 'To', render: (r) => (r.toClass ? <span className={styles.rowMain}><Link className={styles.link} to={`/classes/${r.toClass.id}`}>{r.toClass.name}</Link><span className={styles.small}>{r.toYear.name}</span></span> : '—') },
    { key: 'when', header: 'Confirmed', render: (r) => <span className={styles.rowMain}><span>{formatDateTime(r.createdAt)}</span><span className={styles.small}>{r.createdBy ?? ''}</span></span> },
  ];
  const filtered = Boolean(search || fromYearId || outcome);

  return (
    <ClassesPageFrame title="Promotion history" description="Promotion decisions are kept for good. Last year's classes and enrolments are never changed by a promotion." actions={<Button variant="primary" icon={ArrowUpRight} to="/classes/promotion">Promote students</Button>}>
      {data?.batches.length > 0 && (
        <Card title="Recent promotions" icon={History}>
          <ul className={styles.list}>
            {data.batches.slice(0, 5).map((b) => (
              <li key={b.batchId} className={styles.row}>
                <span className={styles.rowMain}><strong>From {yearName(b.fromYearId)}</strong><span className={styles.small}>{formatDateTime(b.createdAt)}</span></span>
                <span className={styles.chips}>
                  <Badge>{b.total} students</Badge>
                  {Object.entries(b.counts).map(([k, n]) => <Badge key={k} tone={TONE[k]}>{n} {PROMOTION_OUTCOME_LABELS[k].toLowerCase()}</Badge>)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SearchAndFilter value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Student name or admission number" active={filtered} onClear={() => { setSearch(''); setFromYearId(''); setOutcome(''); setPage(1); }}>
        <Select label="From year" value={fromYearId} onChange={(e) => { setFromYearId(e.target.value); setPage(1); }} placeholder="All years" options={(options?.years ?? []).map((y) => ({ value: y.id, label: yearLabel(y) }))} />
        <Select label="Outcome" value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(1); }} placeholder="All outcomes" options={PROMOTION_OUTCOMES.map((o) => ({ value: o, label: PROMOTION_OUTCOME_LABELS[o] }))} />
      </SearchAndFilter>
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load the history">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {loading && !data && <LoadingSpinner block label="Loading…" />}
      {data && !data.total && !filtered && (
        <EmptyState icon={History} title="No promotions yet" actions={<Button variant="primary" to="/classes/promotion">Promote students</Button>}>
          Confirmed promotions appear here.
        </EmptyState>
      )}
      {data && (data.total > 0 || filtered) && (
        <>
          <Card padded={false}><DataTable columns={columns} rows={data.rows} caption="Promotion history" empty="Nothing matches these filters." /></Card>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </>
      )}
    </ClassesPageFrame>
  );
}
