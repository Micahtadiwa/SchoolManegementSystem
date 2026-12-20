import { useState } from 'react';
import { Link } from 'react-router';
import { GraduationCap, Layers, Pencil, RotateCcw, Settings } from 'lucide-react';
import { SCHOOL_PHASES, SCHOOL_PHASE_DESCRIPTIONS, SCHOOL_PHASE_LABELS } from '@smc/shared';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatNumber } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import GradeForm from './components/GradeForm.jsx';
import { refreshAcademicOptions, useAcademicOptions, useYearParam } from './useAcademicOptions.js';
import styles from './Classes.module.css';


/** Grade 1–7 and Form 1–6: which this school uses, descriptions, progression, and the year's classes per grade. */
export default function GradesPage() {
  const { options } = useAcademicOptions();
  const [yearId, setYearId, year] = useYearParam(options);
  const manage = options?.canManage;
  const { data, error, loading, reload } = useAsync(() => (options ? academicService.levels(yearId) : null), `${yearId}:${Boolean(options)}`);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState(null);
  const q = yearId ? `?year=${yearId}` : '';

  async function save(levelId, body) {
    await academicService.updateLevel(levelId, body);
    const name = editing.name;
    setEditing(null);
    setNotice(`${name} was saved.`);
    reload();
    refreshAcademicOptions();
  }

  const columns = [
    {
      key: 'name',
      header: 'Grade / form',
      primary: true,
      render: (l) => (
        <span className={styles.rowMain}>
          <strong>{l.name}</strong>
          {l.description && <span className={styles.small}>{l.description}</span>}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (l) => (l.isActive ? <Badge tone="success" dot>In use</Badge> : <Badge>{l.offered ? 'Switched off' : 'Section not run'}</Badge>) },
    {
      key: 'next',
      header: 'At promotion',
      render: (l) => (l.nextLevel ? <>→ {l.nextLevel.name}{l.promotesToId && <span className={styles.small}> (set)</span>}</> : <Badge tone="primary"><GraduationCap size={12} aria-hidden="true" /> Graduate</Badge>),
    },
    { key: 'classes', header: 'Classes', align: 'right', render: (l) => (l.classes ? <Link className={styles.link} to={`/classes/list?levelId=${l.id}${yearId ? `&year=${yearId}` : ''}`}>{formatNumber(l.classes)}</Link> : '0') },
    { key: 'students', header: 'Students', align: 'right', render: (l) => <span className={styles.num}>{formatNumber(l.students)}{l.capacity ? <span className={styles.small}> / {formatNumber(l.capacity)}</span> : null}</span> },
    { key: 'subjects', header: 'Subjects', align: 'right', render: (l) => <span className={styles.num}>{formatNumber(l.subjects)}</span> },
    ...(manage ? [{ key: 'edit', header: <span className="sr-only">Actions</span>, align: 'right', render: (l) => (l.offered ? <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(l)}>Edit</Button> : null) }] : []),
  ];

  return (
    <ClassesPageFrame
      title="Grades & forms"
      description="ECD A–B, Grade 1–7 and Form 1–6. Only the sections your school runs are used; switch off single grades you don't teach and set how students move up."
      years={options?.years}
      yearId={yearId}
      onYearChange={setYearId}
    >
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load grades">{error.message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {(loading || !options) && !data && <LoadingSpinner block label="Loading…" />}
      {data && (
        <>
          <p className={styles.muted}>Classes, students and subjects are for {year ? <Link className={styles.link} to={`/classes/list${q}`}>{year.name}</Link> : 'the selected year'}.</p>
          <Notification type="info" title={`Sections this school runs: ${data.phases.map((p) => SCHOOL_PHASE_LABELS[p]).join(', ')}`}>
            Sections are chosen in Settings → Registration → School sections.{' '}
            {manage && <Link className={styles.link} to="/settings"><Settings size={13} aria-hidden="true" /> Change sections</Link>}
          </Notification>
          {[...SCHOOL_PHASES].sort((a, b) => Number(data.phases.includes(b)) - Number(data.phases.includes(a))).map((p) => {
            const offered = data.phases.includes(p);
            return (
              <Card
                key={p}
                title={`${SCHOOL_PHASE_LABELS[p]}: ${SCHOOL_PHASE_DESCRIPTIONS[p]}`}
                icon={Layers}
                padded={false}
                className={offered ? undefined : styles.inactive}
                actions={offered ? null : <Badge>Not run by this school</Badge>}
              >
                <DataTable columns={columns} rows={data.levels.filter((l) => l.phase === p)} caption={SCHOOL_PHASE_LABELS[p]} />
              </Card>
            );
          })}
        </>
      )}
      <GradeForm level={editing} levels={data?.levels} onClose={() => setEditing(null)} onSave={save} />
    </ClassesPageFrame>
  );
}
