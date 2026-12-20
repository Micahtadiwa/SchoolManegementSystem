import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CalendarPlus, Eye, History, RotateCcw, Users } from 'lucide-react';
import { PROMOTION_STAYING } from '@smc/shared';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatNumber } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import PromotionConfirmationModal from './components/PromotionConfirmationModal.jsx';
import StudentPromotionTable, { destinationsFor } from './components/StudentPromotionTable.jsx';
import { refreshAcademicOptions, useAcademicOptions, yearLabel } from './useAcademicOptions.js';
import styles from './Classes.module.css';

/** Starting decisions: the suggestion for every student not yet processed; nobody selected. */
function initialDecisions(data) {
  const out = {};
  for (const g of data?.groups ?? []) {
    for (const s of g.students) {
      if (s.processed || s.alreadyIn) continue;
      out[s.id] = { selected: false, outcome: g.suggestion.outcome, toClassId: g.suggestion.toClassId };
    }
  }
  return out;
}

/**
 * End-of-year promotion. The admin chooses the year being closed and the next
 * year, selects students (one by one or whole classes), sets each outcome and
 * destination, previews, and confirms. Nothing changes before the confirmation.
 */
export default function PromotionPage() {
  const { options } = useAcademicOptions();
  const years = useMemo(() => [...(options?.years ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate)), [options]);
  const [fromYearId, setFromYearId] = useState('');
  const [toYearId, setToYearId] = useState('');
  useEffect(() => {
    if (!options || fromYearId) return;
    const from = options.activeYearId ?? years.at(-1)?.id ?? '';
    setFromYearId(from);
  }, [options, years, fromYearId]);
  const fromYear = years.find((y) => y.id === fromYearId);
  const laterYears = years.filter((y) => fromYear && y.startDate > fromYear.startDate && !y.archivedAt);
  useEffect(() => {
    if (fromYear && !laterYears.some((y) => y.id === toYearId)) setToYearId(laterYears[0]?.id ?? '');
  }, [fromYearId, laterYears.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = Boolean(fromYearId && toYearId);
  const { data, error, loading, reload } = useAsync(() => (ready ? academicService.promotionCandidates(fromYearId, toYearId) : null), `${fromYearId}:${toYearId}`);
  const [decisions, setDecisions] = useState({});
  useEffect(() => setDecisions(initialDecisions(data)), [data]);
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [problem, setProblem] = useState(null);
  const [notice, setNotice] = useState(null);

  const change = (id, patch) => setDecisions((d) => {
    const next = { ...d[id], ...patch };
    // Changing the outcome picks a sensible destination again.
    if (patch.outcome && data) {
      const group = data.groups.find((g) => g.students.some((s) => s.id === id));
      const dests = destinationsFor(patch.outcome, group, data.targetClasses);
      if (!PROMOTION_STAYING.includes(patch.outcome)) next.toClassId = null;
      else if (!dests.some((t) => t.id === next.toClassId)) {
        next.toClassId = (patch.outcome === 'promoted' ? dests.find((t) => t.levelId === group.nextLevel?.id && t.stream === group.class.stream) ?? dests.find((t) => t.levelId === group.nextLevel?.id) : dests.find((t) => t.stream === group.class.stream) ?? dests[0])?.id ?? null;
      }
    }
    return { ...d, [id]: next };
  });
  const applyToSelected = (group, outcome) => group.students.forEach((s) => decisions[s.id]?.selected && change(s.id, { outcome }));

  const chosen = Object.entries(decisions).filter(([, d]) => d.selected);
  async function showPreview() {
    setPreviewing(true);
    setProblem(null);
    try {
      setPreview(await academicService.promote({ fromYearId, toYearId, dryRun: true, decisions: chosen.map(([studentId, d]) => ({ studentId, outcome: d.outcome, toClassId: d.toClassId })) }));
    } catch (err) {
      setProblem(err.message);
    } finally {
      setPreviewing(false);
    }
  }
  async function confirm() {
    const r = await academicService.promote({ fromYearId, toYearId, dryRun: false, decisions: chosen.map(([studentId, d]) => ({ studentId, outcome: d.outcome, toClassId: d.toClassId })) });
    setPreview(null);
    setNotice(`${r.saved} student${r.saved === 1 ? '' : 's'} processed. ${r.toYear.name} class lists are updated.`);
    reload();
    refreshAcademicOptions();
  }

  const t = data?.totals;
  return (
    <ClassesPageFrame
      title="Student promotion"
      description="Move students into next year's classes. Last year's classes and enrolments stay as history; nothing happens until you confirm."
      actions={<Button variant="ghost" icon={History} to="/classes/promotion/history">History</Button>}
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      <Card>
        <div className={styles.toolbar}>
          <div className={styles.leftActions}>
            <Select label="Current year (closing)" value={fromYearId} onChange={(e) => setFromYearId(e.target.value)} options={years.map((y) => ({ value: y.id, label: yearLabel(y) }))} placeholder={years.length ? undefined : 'No years'} />
            <ArrowRight size={18} aria-hidden="true" className={styles.arrow} />
            <Select label="Next year" value={toYearId} onChange={(e) => setToYearId(e.target.value)} options={laterYears.map((y) => ({ value: y.id, label: yearLabel(y) }))} placeholder={laterYears.length ? undefined : 'No later year'} />
          </div>
          {options && fromYear && !laterYears.length && <Button variant="primary" icon={CalendarPlus} to="/classes/years?new=1">Create next year</Button>}
        </div>
      </Card>

      {options && fromYear && !laterYears.length && (
        <EmptyState icon={CalendarPlus} title="Create the next academic year first" actions={<Button variant="primary" to="/classes/years?new=1">New academic year</Button>}>
          Students are promoted into a later, open academic year. Create it, then copy this year's classes into it under Academic years.
        </EmptyState>
      )}
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load students">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {(loading || !options) && ready && !data && <LoadingSpinner block label="Loading…" />}

      {data && (
        <>
          <section className={styles.stats} aria-label="Promotion figures">
            <DashboardCard icon={Users} label="Students" value={formatNumber(t.students)} note={`In ${data.fromYear.name} classes`} />
            <DashboardCard icon={ArrowRight} tone="accent" label="Still to process" value={formatNumber(t.pending)} note="Not yet promoted" />
            <DashboardCard icon={History} tone="success" label="Processed" value={formatNumber(t.processed)} note="Already decided" to="/classes/promotion/history" />
            <DashboardCard icon={Users} tone="neutral" label={`${data.toYear.name} classes`} value={formatNumber(data.targetClasses.length)} note="Open classes to promote into" to={`/classes/list?year=${data.toYear.id}`} />
          </section>
          {!data.targetClasses.length && (
            <Notification type="warning" title={`${data.toYear.name} has no classes yet`}>
              Create them, or <Link className={styles.link} to="/classes/years">copy last year's classes</Link> into {data.toYear.name}. Graduating, transferring and withdrawing need no class.
            </Notification>
          )}
          {problem && <Notification type="error" onClose={() => setProblem(null)}>{problem}</Notification>}
          {!data.groups.length && <EmptyState icon={Users} title={`No students in ${data.fromYear.name} classes`}>There is nobody to promote from this year.</EmptyState>}
          {data.groups.map((g) => (
            <StudentPromotionTable key={g.class.id} group={g} targets={data.targetClasses} decisions={decisions} onChange={change} onApplyToSelected={applyToSelected} />
          ))}
          {data.groups.length > 0 && (
            <div className={styles.stickyBar}>
              <span className={styles.muted}>{chosen.length ? `${chosen.length} student${chosen.length === 1 ? '' : 's'} selected` : 'Select students or whole classes to promote.'}</span>
              <Button variant="primary" icon={Eye} onClick={showPreview} loading={previewing} disabled={!chosen.length}>Preview</Button>
            </div>
          )}
        </>
      )}
      <PromotionConfirmationModal preview={preview} onClose={() => setPreview(null)} onConfirm={confirm} />
    </ClassesPageFrame>
  );
}
