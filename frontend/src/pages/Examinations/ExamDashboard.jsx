import { Activity, CalendarClock, CalendarDays, CheckCircle2, FileText, FilePenLine, Layers, Plus, RotateCcw, Users } from 'lucide-react';
import { EXAM_STATUS_TONES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatNumber, timeAgo } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import ExaminationCard from './components/ExaminationCard.jsx';
import { useExamOptions, useUrlFilters, weekdayLabel, yearOptions } from './useExamOptions.js';
import styles from './Examinations.module.css';

/** Staff view of /examinations: figures, upcoming papers, status overview, recent exams and activity. */
export default function ExamDashboard() {
  const { user } = useAuth();
  const [f, setF] = useUrlFilters(['year']);
  const opts = useExamOptions(f.year);
  const dash = useAsync(() => examService.dashboard(f.year || undefined), f.year);
  const d = dash.data;
  const o = opts.data;

  const actions = (
    <>
      {o?.years.length > 0 && (
        <Select label="Academic year" value={f.year || o.yearId || ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value })} />
      )}
      {d?.canManage && <Button to="/examinations/new" variant="primary" icon={Plus}>New examination</Button>}
    </>
  );

  let body;
  if (dash.loading && !d) body = <LoadingSpinner block label="Loading examinations…" />;
  else if (dash.error) {
    body = (
      <Notification type="error" title="Examinations could not be loaded">
        {dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button>
      </Notification>
    );
  } else if (!d?.year) {
    body = (
      <EmptyState icon={CalendarDays} title="No academic year yet">
        Examinations belong to a term of an academic year. An administrator creates years, terms and classes under Classes &amp; Subjects.
      </EmptyState>
    );
  } else {
    const s = d.stats;
    const max = Math.max(1, ...d.statusOverview.map((x) => x.count));
    const days = [];
    for (const p of d.calendar) {
      const last = days[days.length - 1];
      if (last?.date === p.date) last.items.push(p);
      else days.push({ date: p.date, items: [p] });
    }
    body = (
      <>
        <div className={styles.stats}>
          <DashboardCard icon={Layers} label="Examinations" value={formatNumber(s.total)} note={d.year.name} tone="neutral" to="/examinations/list" />
          <DashboardCard icon={CalendarClock} label="Upcoming" value={formatNumber(s.upcoming)} note={s.ongoing ? `${s.ongoing} in progress` : 'Not started yet'} tone="primary" />
          <DashboardCard icon={CheckCircle2} label="Published" value={formatNumber(s.published)} note="Timetable visible to families" tone="success" />
          <DashboardCard icon={FilePenLine} label="Draft" value={formatNumber(s.draft)} note="Includes pending approval" tone="accent" />
          <DashboardCard icon={FileText} label="Papers" value={formatNumber(s.papers)} tone="neutral" />
          <DashboardCard icon={Users} label="Candidates" value={formatNumber(s.candidates)} note="Students in classes of current exams" tone="primary" />
        </div>

        {user?.isGuardian && (
          <Notification type="info" title="Your children's timetables">
            You are also a parent or guardian. <Button size="sm" variant="ghost" to="/examinations/my-children">Open my children's exam timetables</Button>
          </Notification>
        )}

        <div className={styles.grid}>
          <Card title="Upcoming papers" subtitle="Next 45 days" icon={CalendarDays} actions={<Button size="sm" variant="ghost" to="/examinations/timetable">Full timetable</Button>}>
            {days.length ? (
              <ol className={styles.agenda}>
                {days.map((day) => (
                  <li key={day.date} className={styles.agendaDay}>
                    <span className={styles.agendaDate}>
                      <strong>{Number(day.date.slice(8))}</strong>
                      <span>{weekdayLabel(day.date).slice(0, 3)} · {new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(new Date(`${day.date}T00:00:00Z`))}</span>
                    </span>
                    <ul className={styles.agendaItems}>
                      {day.items.map((p) => (
                        <li key={p.id} className={styles.agendaItem}>
                          <span>
                            <strong>{p.startTime ?? '—'}</strong> {p.label} · {p.level}
                          </span>
                          <span className={styles.small}>{p.exam.name}{p.venues.length ? ` · ${p.venues.join(', ')}` : ''}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.muted}>No papers scheduled in the next 45 days.</p>
            )}
          </Card>

          <div className={styles.stack}>
            <Card title="Status overview" icon={Layers}>
              <ul className={styles.overview} aria-label="Examinations by status">
                {d.statusOverview.map((x) => (
                  <li key={x.status}>
                    <span>{x.label}</span>
                    <span className={styles.track} aria-hidden="true"><span className={styles.fill} data-tone={EXAM_STATUS_TONES[x.status]} style={{ width: `${(x.count / max) * 100}%` }} /></span>
                    <strong className={styles.num}>{x.count}</strong>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Recent activity" icon={Activity}>
              {d.activity.length ? (
                <ul className={styles.list}>
                  {d.activity.map((a) => (
                    <li key={a.id} className={styles.row}>
                      <span className={styles.rowMain}>
                        <span>{a.summary}</span>
                        <span className={styles.small}>{a.by ?? 'Someone'} · {timeAgo(a.at)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>Nothing yet.</p>
              )}
            </Card>
          </div>
        </div>

        <Card title="Recently created" icon={FileText} actions={<Button size="sm" variant="ghost" to="/examinations/list">All examinations</Button>}>
          {d.recent.length ? (
            <div className={styles.cards}>{d.recent.map((e) => <ExaminationCard key={e.id} exam={e} />)}</div>
          ) : (
            <EmptyState compact icon={FilePenLine} title="No examinations yet" actions={d.canManage && <Button to="/examinations/new" variant="primary" icon={Plus}>New examination</Button>}>
              Create a test or exam for a term, add its papers and build the timetable.
            </EmptyState>
          )}
        </Card>
      </>
    );
  }

  return <ExamPageFrame actions={actions}>{body}</ExamPageFrame>;
}
