import { Download, Printer, UserRound } from 'lucide-react';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import TimetableFrame from './components/TimetableFrame.jsx';
import TimetableGrid from './components/TimetableGrid.jsx';
import PrintSheet from './components/PrintSheet.jsx';
import { exportLessons, safeName } from './exportCsv.js';
import { pickTerm, pickTimetable, termOptions, useTimetableOptions, useUrlFilters, yearOptions } from './useTimetable.js';
import styles from './Timetable.module.css';

/** Any teacher's week (admins). Teachers see their own under "My timetable". */
export default function TeacherTimetablesPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'teacher']);
  const opts = useTimetableOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const term = pickTerm(year, f.term, o ? pickTimetable(o, f.term || null) : null);
  const timetable = o?.timetables.find((x) => x.term.id === term?.id) ?? null;
  const staff = o?.staff ?? [];
  const teacher = staff.find((s) => s.id === f.teacher) ?? staff.find((s) => s.staffType === 'teaching') ?? staff[0] ?? null;
  const grid = useAsync(() => (timetable && teacher ? timetableService.teacherGrid(timetable.id, teacher.id) : null), timetable && teacher ? `${timetable.id}|${teacher.id}` : '');
  const g = grid.data;

  let body;
  if (opts.loading && !o) body = <LoadingSpinner block label="Loading…" />;
  else if (opts.error) body = <Notification type="error">{opts.error.message}</Notification>;
  else if (!timetable) body = <EmptyState icon={UserRound} title={`No timetable for ${term?.name ?? 'this term'}`}>Create it in the Timetable builder.</EmptyState>;
  else if (!teacher) body = <EmptyState icon={UserRound} title="No staff yet">Add teachers under Teachers &amp; Staff.</EmptyState>;
  else if (grid.loading && !g) body = <LoadingSpinner block label="Loading the timetable…" />;
  else if (grid.error) body = <Notification type="error">{grid.error.message}</Notification>;
  else if (g) {
    body = (
      <Card title={`${g.owner.name} · ${term.name}`} subtitle={`${g.lessons.length} lessons a week${g.owner.jobTitle ? ` · ${g.owner.jobTitle}` : ''}`}>
        <PrintSheet school={o.school} timetable={timetable} title={g.owner.name} subtitle={g.owner.jobTitle}>
          <TimetableGrid periods={g.periods} days={g.days} lessons={g.lessons} mode="teacher" />
        </PrintSheet>
      </Card>
    );
  }

  return (
    <TimetableFrame title="Teacher timetables" description="Each teacher’s weekly lessons with classes, rooms and times.">
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '' })} />
          <Select label="Term" value={term?.id ?? ''} options={termOptions(year, o.timetables)} onChange={(e) => setF({ term: e.target.value })} />
          <Select label="Teacher" value={teacher?.id ?? ''} options={staff.map((s) => ({ value: s.id, label: s.name, group: s.staffType === 'teaching' ? 'Teaching staff' : 'Other staff' }))} onChange={(e) => setF({ teacher: e.target.value })} />
          <div className={styles.actions}>
            <Button variant="secondary" icon={Printer} disabled={!g} onClick={() => window.print()}>Print</Button>
            <Button variant="secondary" icon={Download} disabled={!g} onClick={() => exportLessons(`timetable-${safeName(g.owner.name)}-${safeName(timetable.term.name)}.csv`, g)}>CSV</Button>
          </div>
        </div>
      )}
      {body}
    </TimetableFrame>
  );
}
