import { Link } from 'react-router';
import { AlertTriangle, BookOpen, CalendarRange, ChartColumn, GraduationCap, Layers, Plus, RotateCcw, School, Split, UserCog, UserX, Users } from 'lucide-react';
import { academicService } from '../../services/academicService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatNumber } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import { CapacityBar } from './components/ClassCapacityCard.jsx';
import ClassesPageFrame from './components/ClassesPageFrame.jsx';
import { useAcademicOptions, useYearParam } from './useAcademicOptions.js';
import styles from './Classes.module.css';

function ShareRow({ label, value, total, note }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <li className={styles.share}>
      <div className={styles.shareTop}>
        <span>{label}</span>
        <span className={styles.shareValue}>{note}</span>
      </div>
      <div className={styles.track} role="presentation"><div className={styles.fill} style={{ width: `${pct}%` }} /></div>
    </li>
  );
}

/** Classes & Subjects overview: totals, distributions and what needs attention, for one academic year. */
export default function ClassesPage() {
  const { options, error: optionsError } = useAcademicOptions();
  const [yearId, setYearId] = useYearParam(options);
  const { data, error, loading, reload } = useAsync(() => (options ? academicService.overview(yearId) : null), `${yearId}:${Boolean(options)}`);
  const manage = options?.canManage;
  const t = data?.totals;
  const v = (n) => (error ? '—' : formatNumber(n ?? 0));
  const busy = loading || !options;
  const year = data?.year;
  const q = year ? `?year=${year.id}` : '';
  const maxStudents = Math.max(1, ...(data?.classDistribution ?? []).map((r) => r.students));

  return (
    <ClassesPageFrame
      years={options?.years}
      yearId={yearId}
      onYearChange={setYearId}
      actions={manage && <Button variant="primary" icon={Plus} to={`/classes/list${q}${q ? '&' : '?'}new=1`}>New class</Button>}
    >
      <section className={styles.stats} aria-label="Classes and subjects figures">
        <DashboardCard icon={Layers} label="Grades & forms" value={v(t?.grades)} note="In use at this school" to="/classes/grades" loading={busy} />
        <DashboardCard icon={School} label="Classes" value={v(t?.classes)} note={year ? year.name : 'No academic year'} to={`/classes/list${q}`} loading={busy} />
        <DashboardCard icon={Split} tone="neutral" label="Streams" value={v(t?.streams)} note="Different streams" loading={busy} />
        <DashboardCard icon={BookOpen} tone="neutral" label="Subjects" value={v(t?.subjects)} note="Active subjects" to="/classes/subjects" loading={busy} />
        <DashboardCard icon={Users} tone="success" label="Students allocated" value={v(t?.students)} note="In a class this year" loading={busy} />
        <DashboardCard icon={UserCog} tone="accent" label="Teachers assigned" value={v(t?.teachers)} note="Class or subject teachers" to={`/classes/allocations${q}`} loading={busy} />
      </section>

      {(error || optionsError) && (
        <div className={styles.state}>
          <Notification type="error" title="Could not load the overview">{(error ?? optionsError).message}</Notification>
          <Button icon={RotateCcw} onClick={reload}>Try again</Button>
        </div>
      )}
      {busy && !error && <LoadingSpinner block label="Loading…" />}

      {data && !year && (
        <EmptyState
          icon={CalendarRange}
          title="No academic year yet"
          actions={manage && <Button variant="primary" icon={Plus} to="/classes/years?new=1">Create the academic year</Button>}
        >
          Start by creating the academic year with its terms. Classes, subjects and allocations belong to a year.
        </EmptyState>
      )}

      {data && year && (
        <>
          {year.archivedAt && <Notification type="info" title={`${year.name} is archived`}>You are looking at a completed year. Its classes and records are read-only.</Notification>}
          <div className={styles.grid}>
            <Card title="Class distribution" icon={ChartColumn} subtitle="Students per grade or form">
              {data.classDistribution.some((r) => r.classes) ? (
                <ul className={styles.shares}>
                  {data.classDistribution.filter((r) => r.classes).map((r) => (
                    <ShareRow
                      key={r.levelId}
                      label={`${r.name} · ${r.classes} class${r.classes === 1 ? '' : 'es'}`}
                      value={r.students}
                      total={maxStudents}
                      note={`${formatNumber(r.students)}${r.capacity ? ` / ${formatNumber(r.capacity)}` : ''} students`}
                    />
                  ))}
                </ul>
              ) : (
                <EmptyState compact icon={School} title="No classes in this year" actions={manage && <Button variant="primary" icon={Plus} to={`/classes/list${q}${q ? '&' : '?'}new=1`}>Create a class</Button>}>
                  Create classes and streams, or copy them from last year under Academic years.
                </EmptyState>
              )}
            </Card>

            <Card title="Classes without a class teacher" icon={UserX} actions={<Button size="sm" variant="ghost" to={`/classes/list${q}${q ? '&' : '?'}noTeacher=true`}>See all</Button>}>
              {data.withoutClassTeacher.length ? (
                <ul className={styles.list}>
                  {data.withoutClassTeacher.slice(0, 8).map((c) => (
                    <li key={c.id} className={styles.row}>
                      <span className={styles.rowMain}><Link to={`/classes/${c.id}`}>{c.name}</Link><span className={styles.small}>{c.enrolled} students</span></span>
                      {manage && <Button size="sm" variant="secondary" to={`/classes/${c.id}?tab=teachers`}>Assign</Button>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>{data.totals.classes ? 'Every class has a class teacher.' : 'Nothing here yet.'}</p>
              )}
            </Card>

            <Card title="Subject distribution" icon={BookOpen} subtitle="Grades taking each subject and classes with a teacher" actions={<Button size="sm" variant="ghost" to={`/classes/subjects${q}`}>Manage</Button>}>
              {data.subjectDistribution.length ? (
                <ul className={styles.shares}>
                  {data.subjectDistribution.map((s) => (
                    <ShareRow key={s.subjectId} label={`${s.name} (${s.code})`} value={s.taught} total={s.classes} note={`${s.levels} grade${s.levels === 1 ? '' : 's'} · ${s.taught}/${s.classes} classes taught`} />
                  ))}
                </ul>
              ) : (
                <EmptyState compact icon={BookOpen} title="No subjects assigned to grades" actions={manage && <Button variant="secondary" to={`/classes/subjects${q}`}>Assign subjects</Button>}>
                  Choose which grades take each subject this year.
                </EmptyState>
              )}
            </Card>

            <Card title="Classes near capacity" icon={AlertTriangle} subtitle={`At ${Math.round(data.nearCapacityRatio * 100)}% or more of capacity`}>
              {data.nearCapacity.length ? (
                <ul className={styles.list}>
                  {data.nearCapacity.slice(0, 8).map((c) => (
                    <li key={c.id} className={styles.row}>
                      <span className={styles.rowMain}><Link to={`/classes/${c.id}`}>{c.name}</Link></span>
                      <span className={styles.rowEnd}>
                        <CapacityBar enrolled={c.enrolled} capacity={c.capacity} compact />
                        {c.state === 'full' && <Badge tone="error">Full</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>No class is close to full.</p>
              )}
              {data.noCapacity > 0 && <p className={styles.small}>{data.noCapacity} class{data.noCapacity === 1 ? ' has' : 'es have'} no capacity set (created from Students or Staff). Set one when you edit the class.</p>}
            </Card>

            <Card title="Recently created classes" icon={GraduationCap} actions={<Button size="sm" variant="ghost" to={`/classes/list${q}`}>All classes</Button>}>
              {data.recentClasses.length ? (
                <ul className={styles.list}>
                  {data.recentClasses.map((c) => (
                    <li key={c.id} className={styles.row}>
                      <span className={styles.rowMain}>
                        <Link to={`/classes/${c.id}`}>{c.name}</Link>
                        <span className={styles.small}>{c.classTeacher ? c.classTeacher.name : 'No class teacher'}</span>
                      </span>
                      <CapacityBar enrolled={c.enrolled} capacity={c.capacity} compact />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>No classes yet.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </ClassesPageFrame>
  );
}
