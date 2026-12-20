import { useState } from 'react';
import { CalendarPlus, Clock, PencilRuler, Printer, RotateCcw } from 'lucide-react';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import TimetableFrame from './components/TimetableFrame.jsx';
import TimetableGrid from './components/TimetableGrid.jsx';
import LessonModal, { ConflictList } from './components/LessonModal.jsx';
import StatusBar from './components/StatusBar.jsx';
import PrintSheet from './components/PrintSheet.jsx';
import { pickTerm, pickTimetable, termOptions, useTimetableOptions, useUrlFilters, yearOptions } from './useTimetable.js';
import styles from './Timetable.module.css';

/** Build a class's weekly timetable: click an empty cell to add, a lesson to edit, drag to move. */
export default function BuilderPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class']);
  const [version, setVersion] = useState(0);
  const opts = useAsync(() => timetableService.options(f.year || undefined), `${f.year}|${version}`);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const t = o && year ? pickTimetable(o, f.term || null) : null;
  const term = pickTerm(year, f.term, t);
  const timetable = o?.timetables.find((x) => x.term.id === term?.id) ?? null;
  const classes = (o?.classes ?? []).filter((c) => !c.archived);
  const cls = classes.find((c) => c.id === f.class) ?? classes[0] ?? null;

  const grid = useAsync(() => (timetable && cls ? timetableService.classGrid(timetable.id, cls.id) : null), timetable && cls ? `${timetable.id}|${cls.id}|${version}` : '');
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [moveError, setMoveError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [problems, setProblems] = useState(null);
  const refresh = (msg, warnings) => { setModal(null); setNotice(msg ? { text: msg, warnings } : null); setVersion((v) => v + 1); };

  const move = async (lesson, day, periodId) => {
    setBusyId(lesson.id);
    setMoveError(null);
    setNotice(null);
    try {
      const res = await timetableService.updateEntry(lesson.id, { classId: lesson.classId, day, periodId, subjectId: lesson.subject.id, teacherId: lesson.teacher?.id ?? null, roomId: lesson.room?.id ?? null });
      refresh('Lesson moved.', res.warnings);
    } catch (err) {
      setMoveError({ message: err.message, conflicts: err.details?.conflicts ?? [], warnings: err.details?.warnings ?? [] });
    } finally {
      setBusyId(null);
    }
  };

  const pickers = o && (
    <div className={styles.filters}>
      <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '' })} />
      <Select label="Term" value={term?.id ?? ''} options={termOptions(year, o.timetables)} onChange={(e) => setF({ term: e.target.value })} />
      {timetable && <Select label="Class" value={cls?.id ?? ''} options={classes.map((c) => ({ value: c.id, label: c.name, group: c.levelName }))} onChange={(e) => setF({ class: e.target.value })} />}
    </div>
  );

  let body;
  if (opts.loading && !o) body = <LoadingSpinner block label="Loading…" />;
  else if (opts.error) body = <Notification type="error" title="The timetable could not be loaded">{opts.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={opts.reload}>Try again</Button></Notification>;
  else if (!year) body = <EmptyState icon={PencilRuler} title="No academic year yet">Create a year with terms and classes under Classes &amp; Subjects first.</EmptyState>;
  else if (!o.periods.some((p) => p.kind === 'lesson')) {
    body = <EmptyState icon={Clock} title="Set up the school day first" actions={<Button to="/timetable/periods" variant="primary">Periods &amp; settings</Button>}>Add your periods (lessons, breaks, lunch) and school days. Every timetable uses them.</EmptyState>;
  } else if (!term) body = <EmptyState icon={PencilRuler} title="No terms">Add terms to {year.name} under Classes &amp; Subjects.</EmptyState>;
  else if (!timetable) {
    body = (
      <EmptyState icon={CalendarPlus} title={`No timetable for ${term.name} yet`} actions={!year.archivedAt && <Button variant="primary" icon={CalendarPlus} onClick={() => setModal({ kind: 'create' })}>Create timetable</Button>}>
        A draft timetable is private to administrators until you publish it.
      </EmptyState>
    );
  } else if (!cls) body = <EmptyState icon={PencilRuler} title="No classes">Create classes for {year.name} under Classes &amp; Subjects.</EmptyState>;
  else {
    const g = grid.data;
    const editable = !timetable.readOnly;
    body = (
      <>
        <StatusBar timetable={timetable} version={version} onChanged={refresh} onDeleted={() => refresh('Draft deleted.')} onProblems={setProblems} />
        {timetable.readOnly && <Notification type="info">This timetable is {timetable.status === 'archived' ? 'archived' : 'in an archived year'} and read-only.</Notification>}
        {notice && (
          <Notification type="success" onClose={() => setNotice(null)} title={notice.text}>
            {notice.warnings?.length > 0 && <ul className={styles.inlineList}>{notice.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          </Notification>
        )}
        {moveError && (
          <div>
            <Notification type="error" title="The lesson was not moved" onClose={() => setMoveError(null)}>{moveError.conflicts.length ? 'Nothing changed. Details below.' : moveError.message}</Notification>
            <ConflictList conflicts={moveError.conflicts} />
          </div>
        )}
        {problems && (
          <Notification type="error" title="Fix these before publishing" onClose={() => setProblems(null)}>
            <ul className={styles.inlineList}>{problems.map((p, i) => <li key={i}>{p.message}</li>)}</ul>
          </Notification>
        )}
        <Card
          title={`${cls.name} · ${term.name}`}
          subtitle={editable ? 'Click an empty period to add a lesson, a lesson to change it, or drag it to another period. Every change is checked for clashes.' : undefined}
          actions={<Button size="sm" variant="ghost" icon={Printer} onClick={() => window.print()}>Print</Button>}
        >
          {grid.loading && !g ? <LoadingSpinner block label="Loading the timetable…" /> : grid.error ? <Notification type="error">{grid.error.message}</Notification> : g && (
            <PrintSheet school={o.school} timetable={timetable} title={cls.name} subtitle={g.owner.classTeacher ? `Class teacher: ${g.owner.classTeacher}` : cls.levelName}>
              <TimetableGrid
                periods={g.periods}
                days={g.days}
                lessons={g.lessons}
                mode="class"
                editable={editable}
                busyId={busyId}
                problemIds={new Set((problems ?? []).map((p) => p.lessonId).filter(Boolean))}
                onAdd={(day, period) => setModal({ kind: 'lesson', slot: { day, periodId: period.id } })}
                onLessonClick={editable ? (lesson) => setModal({ kind: 'lesson', lesson }) : undefined}
                onMove={move}
              />
            </PrintSheet>
          )}
        </Card>
      </>
    );
  }

  return (
    <TimetableFrame title="Timetable builder" description="Choose the year, term and class, then build the week lesson by lesson.">
      {pickers}
      {body}
      {modal?.kind === 'lesson' && <LessonModal options={o} timetable={timetable} cls={cls} lesson={modal.lesson ?? null} slot={modal.slot} onClose={() => setModal(null)} onSaved={refresh} />}
      {modal?.kind === 'create' && <CreateModal options={o} year={year} term={term} onClose={() => setModal(null)} onDone={(res) => refresh(`Timetable created as a draft${res.copied ? ` with ${res.copied} copied lessons` : ''}${res.skipped ? ` (${res.skipped} skipped: their class, period or day no longer fits)` : ''}.`)} />}
    </TimetableFrame>
  );
}

function CreateModal({ options, year, term, onClose, onDone }) {
  const [copyFromId, setCopyFromId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const others = options.timetables.filter((x) => x.term.id !== term.id && x.lessons > 0);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await timetableService.create({ termId: term.id, copyFromId: copyFromId || null }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`New timetable for ${term.name}`} description={`${year.name}. It starts as a draft that only administrators see.`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={go}>Create draft</Button></>}>
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <Select label="Start from" value={copyFromId} placeholder="An empty timetable" options={others.map((x) => ({ value: x.id, label: `Copy ${x.term.name} (${x.lessons} lessons, ${x.statusLabel.toLowerCase()})` }))} onChange={(e) => setCopyFromId(e.target.value)} hint="Copied lessons keep their class, day, period, subject, teacher and room. Teachers who left and rooms out of use are left blank." />
      </div>
    </Modal>
  );
}
