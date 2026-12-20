import { Link } from 'react-router';
import { AlertTriangle, BookOpen, CalendarCheck2, CalendarX2, Clock, DoorOpen, PencilRuler, RotateCcw, School, Users, UserRound } from 'lucide-react';
import { TIMETABLE_STATUS_TONES, WEEKDAY_LABELS } from '@smc/shared';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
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
import TimetableFrame from './components/TimetableFrame.jsx';
import { useTimetableOptions, useUrlFilters, yearOptions } from './useTimetable.js';
import styles from './Timetable.module.css';

const STATE = { complete: { label: 'Complete', tone: 'success' }, partial: { label: 'In progress', tone: 'accent' }, empty: { label: 'No lessons', tone: 'neutral' } };
const QUICK = [
  { to: '/timetable/builder', icon: PencilRuler, title: 'Timetable builder', text: 'Add, move and remove lessons' },
  { to: '/timetable/classes', icon: School, title: 'Class timetables', text: 'View, print and export' },
  { to: '/timetable/teachers', icon: UserRound, title: 'Teacher timetables', text: 'Each teacher’s week' },
  { to: '/timetable/rooms', icon: DoorOpen, title: 'Rooms', text: 'Rooms, capacity and bookings' },
  { to: '/timetable/periods', icon: Clock, title: 'Periods & settings', text: 'School day and school days' },
];

/** Admin overview of /timetable: figures, class progress, teacher loads, lessons per day and problems. */
export default function TimetableDashboard() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'teacher', 'day']);
  const opts = useTimetableOptions(f.year);
  const o = opts.data;
  const query = { academicYearId: f.year || undefined, termId: f.term || undefined, classId: f.class || undefined, teacherId: f.teacher || undefined, day: f.day || undefined };
  const dash = useAsync(() => timetableService.dashboard(query), JSON.stringify(query));
  const d = dash.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));

  const filters = o && (
    <div className={styles.filters}>
      <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '' })} />
      <Select label="Term" value={f.term || d?.term?.id || ''} options={(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))} onChange={(e) => setF({ term: e.target.value })} />
      <Select label="Class" value={f.class} placeholder="All classes" options={o.classes.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name, group: c.levelName }))} onChange={(e) => setF({ class: e.target.value })} />
      <Select label="Teacher" value={f.teacher} placeholder="All teachers" options={o.staff.map((s) => ({ value: s.id, label: s.name }))} onChange={(e) => setF({ teacher: e.target.value })} />
      <Select label="Day" value={f.day} placeholder="All days" options={o.schoolDays.map((x) => ({ value: x, label: WEEKDAY_LABELS[x] }))} onChange={(e) => setF({ day: e.target.value })} />
    </div>
  );

  let body;
  if (dash.loading && !d) body = <LoadingSpinner block label="Loading the timetable…" />;
  else if (dash.error) body = <Notification type="error" title="The timetable could not be loaded">{dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button></Notification>;
  else if (!d?.year) body = <EmptyState icon={School} title="No academic year yet">Create a year with terms and classes under Classes &amp; Subjects first.</EmptyState>;
  else {
    const s = d.stats;
    const max = Math.max(1, ...d.days.map((x) => x.lessons));
    body = (
      <>
        {!d.periodsSet && <Notification type="warning" title="The school day isn’t set up">Add periods, breaks and school days first. <Button size="sm" variant="ghost" to="/timetable/periods">Periods &amp; settings</Button></Notification>}
        {d.timetable ? (
          <Notification type={d.timetable.status === 'published' ? 'success' : 'info'} title={`${d.term?.name} timetable: ${d.timetable.statusLabel}`}>
            {d.timetable.status === 'draft' && 'Only administrators can see it until it is published. '}
            {d.timetable.changedSincePublish && 'It has changed since it was published; publish the changes to notify teachers and families. '}
            <Button size="sm" variant="ghost" to={`/timetable/builder?year=${d.year.id}&term=${d.term.id}`}>Open in the builder</Button>
          </Notification>
        ) : d.term && (
          <Notification type="info" title={`No timetable for ${d.term.name} yet`}>
            <Button size="sm" variant="ghost" to={`/timetable/builder?year=${d.year.id}&term=${d.term.id}`}>Create it in the builder</Button>
          </Notification>
        )}
        <div className={styles.stats}>
          <DashboardCard icon={School} label="Classes" value={formatNumber(s.classes)} tone="neutral" to="/timetable/classes" />
          <DashboardCard icon={CalendarCheck2} label="Complete timetables" value={formatNumber(s.complete)} note={s.partial ? `${s.partial} in progress` : 'Every lesson period filled'} tone="success" />
          <DashboardCard icon={CalendarX2} label="Without a timetable" value={formatNumber(s.empty)} note="Classes with no lessons" tone="accent" />
          <DashboardCard icon={BookOpen} label="Lessons a week" value={formatNumber(s.lessons)} tone="primary" />
          <DashboardCard icon={Users} label="Teachers assigned" value={formatNumber(s.teachers)} tone="primary" to="/timetable/teachers" />
          <DashboardCard icon={DoorOpen} label="Rooms in use" value={formatNumber(s.rooms)} tone="neutral" to="/timetable/rooms" />
          <DashboardCard icon={AlertTriangle} label="Problems" value={formatNumber(s.problems)} note={s.problems ? 'Fix before publishing' : 'No clashes or invalid lessons'} tone={s.problems ? 'accent' : 'success'} />
        </div>

        {d.problems.filter((p) => p.code !== 'NO_LESSONS').length > 0 && (
          <Notification type="error" title="Problems in this timetable">
            <ul className={styles.inlineList}>{d.problems.filter((p) => p.code !== 'NO_LESSONS').slice(0, 10).map((p, i) => <li key={i}>{p.message}</li>)}</ul>
          </Notification>
        )}
        {d.warnings.length > 0 && <Notification type="warning" title="Worth checking"><ul className={styles.inlineList}>{d.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notification>}

        <div className={styles.grid2}>
          <Card title="Classes" subtitle={d.teachingPeriods ? `Complete = all ${d.classes[0]?.slots ?? 0} lesson periods of the week filled` : undefined} padded={false}>
            <DataTable
              columns={[
                { key: 'name', header: 'Class', primary: true, render: (c) => <strong>{c.name}</strong> },
                { key: 'lessons', header: 'Lessons', align: 'right', render: (c) => `${c.lessons}${c.slots ? ` / ${c.slots}` : ''}` },
                { key: 'state', header: 'Timetable', render: (c) => <Badge tone={STATE[c.state].tone} dot>{STATE[c.state].label}</Badge> },
                { key: 'go', header: '', render: (c) => d.timetable && <Button size="sm" variant="ghost" to={`/timetable/builder?year=${d.year.id}&term=${d.term.id}&class=${c.id}`}>Edit</Button> },
              ]}
              rows={d.classes}
              empty="No classes in this year."
            />
          </Card>
          <div className={styles.stack}>
            <Card title="Lessons per day">
              {d.days.length ? (
                <ul className={styles.bars}>
                  {d.days.map((x) => (
                    <li key={x.day}>
                      <span>{x.label}</span>
                      <span className={styles.track}><span className={styles.fill} style={{ width: `${(x.lessons / max) * 100}%` }} /></span>
                      <span className={styles.barValue}>{x.lessons}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.muted}>No lessons yet.</p>}
            </Card>
            <Card title="Teacher loads" subtitle="Lessons a week in these filters" padded={false}>
              <DataTable
                columns={[
                  { key: 'name', header: 'Teacher', primary: true, render: (t) => <span className={styles.cellMain}><strong>{t.name}</strong><span className={styles.small}>{t.classes.join(', ')}</span></span> },
                  { key: 'n', header: 'Lessons', align: 'right', render: (t) => <span className={styles.badges}>{t.lessons}{t.heavy && <Badge tone="accent">Heavy</Badge>}</span> },
                  { key: 'go', header: '', render: (t) => d.timetable && <Button size="sm" variant="ghost" to={`/timetable/teachers?year=${d.year.id}&term=${d.term.id}&teacher=${t.id}`}>View</Button> },
                ]}
                rows={d.teachers}
                empty="No teachers on lessons yet."
              />
            </Card>
          </div>
        </div>

        {d.timetables.length > 0 && (
          <Card title={`Timetables of ${d.year.name}`} padded={false}>
            <DataTable
              columns={[
                { key: 'term', header: 'Term', primary: true, render: (t) => t.term.name },
                { key: 'status', header: 'Status', render: (t) => <Badge tone={TIMETABLE_STATUS_TONES[t.status]} dot>{t.statusLabel}</Badge> },
                { key: 'lessons', header: 'Lessons', align: 'right', render: (t) => t.lessons },
                { key: 'pub', header: 'Published by', render: (t) => (t.publishedBy ? t.publishedBy : '—') },
                { key: 'go', header: '', render: (t) => <Button size="sm" variant="ghost" to={`/timetable/builder?year=${d.year.id}&term=${t.term.id}`}>Open</Button> },
              ]}
              rows={d.timetables}
            />
          </Card>
        )}
      </>
    );
  }

  return (
    <TimetableFrame>
      <div className={styles.quick}>
        {QUICK.map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to} className={styles.quickLink}><Icon size={18} aria-hidden="true" /><span><strong>{title}</strong><span>{text}</span></span></Link>
        ))}
      </div>
      {filters}
      {body}
    </TimetableFrame>
  );
}
