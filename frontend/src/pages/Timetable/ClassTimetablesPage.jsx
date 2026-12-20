import { Download, Printer, School } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import Select from '../../components/common/Select.jsx';
import TimetableFrame from './components/TimetableFrame.jsx';
import TimetableGrid from './components/TimetableGrid.jsx';
import PrintSheet from './components/PrintSheet.jsx';
import { exportLessons, safeName } from './exportCsv.js';
import { pickTerm, pickTimetable, termOptions, useTimetableOptions, useUrlFilters, yearOptions } from './useTimetable.js';
import styles from './Timetable.module.css';

/** A class's week (switch classes without leaving), or the whole school for printing. Teachers see published timetables only. */
export default function ClassTimetablesPage() {
  const { user } = useAuth();
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'view']);
  const opts = useTimetableOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const t0 = o ? pickTimetable(o, f.term || null) : null;
  const term = pickTerm(year, f.term, t0);
  const timetable = o?.timetables.find((x) => x.term.id === term?.id) ?? null;
  const classes = (o?.classes ?? []).filter((c) => !c.archived);
  const cls = classes.find((c) => c.id === f.class) ?? classes[0] ?? null;
  const whole = f.view === 'school';

  const grid = useAsync(() => (timetable && cls && !whole ? timetableService.classGrid(timetable.id, cls.id) : null), timetable && cls && !whole ? `${timetable.id}|${cls.id}` : '');
  const overview = useAsync(() => (timetable && whole ? timetableService.overview(timetable.id) : null), timetable && whole ? timetable.id : '');

  let body;
  if (opts.loading && !o) body = <LoadingSpinner block label="Loading…" />;
  else if (opts.error) body = <Notification type="error">{opts.error.message}</Notification>;
  else if (!timetable) {
    body = <EmptyState icon={School} title={`No ${user?.role === 'admin' ? '' : 'published '}timetable for ${term?.name ?? 'this term'}`}>{user?.role === 'admin' ? 'Create it in the Timetable builder.' : 'It appears here once the school publishes it.'}</EmptyState>;
  } else if (whole) {
    const d = overview.data;
    body = overview.loading && !d ? <LoadingSpinner block label="Loading every class…" /> : overview.error ? <Notification type="error">{overview.error.message}</Notification> : d && (
      <div className={styles.printAll}>
        {d.classes.map((c, i) => (
          <Card key={c.id} title={c.name}>
            <PrintSheet school={o.school} timetable={timetable} title={c.name} breakAfter={i < d.classes.length - 1}>
              <TimetableGrid periods={d.periods} days={d.days} lessons={d.lessons.filter((l) => l.classId === c.id)} mode="class" />
            </PrintSheet>
          </Card>
        ))}
      </div>
    );
  } else if (!cls) body = <EmptyState icon={School} title="No classes">There are no classes in {year?.name}.</EmptyState>;
  else {
    const g = grid.data;
    body = grid.loading && !g ? <LoadingSpinner block label="Loading the timetable…" /> : grid.error ? <Notification type="error">{grid.error.message}</Notification> : g && (
      <Card title={`${cls.name} · ${term.name}`} subtitle={`${g.lessons.length} lessons a week${g.owner.classTeacher ? ` · class teacher ${g.owner.classTeacher}` : ''}`}>
        <PrintSheet school={o.school} timetable={timetable} title={cls.name} subtitle={g.owner.classTeacher ? `Class teacher: ${g.owner.classTeacher}` : g.owner.level}>
          <TimetableGrid periods={g.periods} days={g.days} lessons={g.lessons} mode="class" />
        </PrintSheet>
      </Card>
    );
  }

  return (
    <TimetableFrame title="Class timetables" description="Each class’s week with subjects, teachers, rooms and times. Print it or save it as PDF, or export it as CSV.">
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '' })} />
          <Select label="Term" value={term?.id ?? ''} options={termOptions(year, o.timetables)} onChange={(e) => setF({ term: e.target.value })} />
          <SegmentedControl label="Show" options={[{ value: 'class', label: 'One class' }, { value: 'school', label: 'Whole school' }]} value={whole ? 'school' : 'class'} onChange={(v) => setF({ view: v === 'school' ? 'school' : '' })} />
          {!whole && <Select label="Class" value={cls?.id ?? ''} options={classes.map((c) => ({ value: c.id, label: c.name, group: c.levelName }))} onChange={(e) => setF({ class: e.target.value })} />}
          <div className={styles.actions}>
            <Button variant="secondary" icon={Printer} disabled={!timetable} onClick={() => window.print()}>{whole ? 'Print all classes' : 'Print'}</Button>
            <Button
              variant="secondary"
              icon={Download}
              disabled={whole ? !overview.data : !grid.data}
              onClick={() => (whole
                ? exportLessons(`timetable-${safeName(timetable.term.name)}-all-classes.csv`, overview.data)
                : exportLessons(`timetable-${safeName(cls.name)}-${safeName(timetable.term.name)}.csv`, grid.data, { withClass: false }))}
            >
              CSV
            </Button>
          </div>
        </div>
      )}
      {timetable && timetable.status !== 'published' && <Notification type="info">This timetable is {timetable.statusLabel.toLowerCase()}: parents, students and teachers can’t see it.</Notification>}
      {body}
    </TimetableFrame>
  );
}
