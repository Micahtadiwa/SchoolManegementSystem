import { Link } from 'react-router';
import { Activity, CalendarCheck, ClipboardCheck, Clock, Percent, RotateCcw, ShieldCheck, UserCheck, Users, UserX } from 'lucide-react';
import { ATTENDANCE_STATUSES, ATTENDANCE_STATUS_LABELS } from '@smc/shared';
import { attendanceService } from '../../services/attendanceService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatNumber, timeAgo } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import AttendancePageFrame from './components/AttendancePageFrame.jsx';
import AttendanceStatusBadge from './components/AttendanceStatusBadge.jsx';
import TrendChart from './components/TrendChart.jsx';
import { dayLabel, rateText, termOptions, useAttendanceOptions, useUrlFilters, yearOptions } from './useAttendanceOptions.js';
import styles from './Attendance.module.css';

const FILTERS = ['year', 'term', 'date', 'class', 'status'];

/** Staff view of /attendance: today's figures, registers per class, trend, absentees and recent activity. */
export default function AttendanceDashboard() {
  const [f, setF] = useUrlFilters(FILTERS);
  const opts = useAttendanceOptions(f.year);
  const query = { academicYearId: f.year, termId: f.term, date: f.date, classId: f.class, status: f.status };
  const dash = useAsync(() => attendanceService.dashboard(query), JSON.stringify(query));

  const o = opts.data;
  const d = dash.data;
  const year = o?.years.find((y) => y.id === (f.year || o?.yearId));
  const term = year?.terms.find((t) => t.id === f.term);
  const regLink = (classId) => `/attendance/register?year=${d?.year?.id ?? ''}&class=${classId}&date=${d?.date ?? ''}`;

  const filters = (
    <Card>
      <div className={styles.filters}>
        <Select label="Academic year" value={f.year || o?.yearId || ''} options={yearOptions(o?.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '', date: '' })} disabled={!o?.years.length} />
        <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, date: '' })} disabled={!year} />
        <Input
          label="Date"
          type="date"
          value={f.date || d?.date || ''}
          min={term?.startDate ?? year?.startDate}
          max={term?.endDate ?? year?.endDate}
          onChange={(e) => setF({ date: e.target.value })}
        />
        <Select label="Class" value={f.class} options={[{ value: '', label: o?.scope === 'own_classes' ? 'All my classes' : 'All classes' }, ...(o?.classes ?? []).map((c) => ({ value: c.id, label: c.name }))]} onChange={(e) => setF({ class: e.target.value })} />
        <Select
          label="Students listed"
          value={f.status}
          options={[{ value: '', label: 'Absent, late & excused' }, ...ATTENDANCE_STATUSES.map((s) => ({ value: s, label: `${ATTENDANCE_STATUS_LABELS[s]} only` }))]}
          onChange={(e) => setF({ status: e.target.value })}
        />
      </div>
    </Card>
  );

  let body;
  if (dash.loading && !d) body = <LoadingSpinner block label="Loading attendance…" />;
  else if (dash.error) {
    body = (
      <Notification type="error" title="Attendance could not be loaded">
        {dash.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={dash.reload}>Try again</Button>
      </Notification>
    );
  } else if (!d?.year) {
    body = (
      <EmptyState icon={CalendarCheck} title="No academic year yet">
        Attendance is taken per academic year. An administrator creates years and classes under Classes &amp; Subjects.
      </EmptyState>
    );
  } else {
    const s = d.stats;
    body = (
      <>
        <div className={styles.stats}>
          <DashboardCard icon={Users} label="Expected" value={formatNumber(s.expected)} note={`${formatNumber(s.total)} marked · ${formatNumber(s.unmarked)} not marked`} tone="neutral" />
          <DashboardCard icon={UserCheck} label="Present" value={formatNumber(s.present)} tone="success" />
          <DashboardCard icon={UserX} label="Absent" value={formatNumber(s.absent)} tone="accent" />
          <DashboardCard icon={Clock} label="Late" value={formatNumber(s.late)} tone="accent" />
          <DashboardCard icon={ShieldCheck} label="Excused" value={formatNumber(s.excused)} tone="primary" />
          <DashboardCard icon={Percent} label="Attendance" value={rateText(s.rate)} note="Present + late, of students marked" tone="primary" />
        </div>

        {d.isWeekend && <Notification type="info" title={`${dayLabel(d.date)} is a weekend`}>Most registers are only taken on school days.</Notification>}
        {d.registersMissing > 0 && (
          <Notification type="warning" title={`${d.registersMissing} class register${d.registersMissing === 1 ? ' has' : 's have'} not been taken for ${dayLabel(d.date)}`}>
            Unmarked students are not counted as present.
          </Notification>
        )}

        <div className={styles.grid}>
          <Card title={`Registers · ${dayLabel(d.date)}`} subtitle={d.term ? `${d.year.name}, ${d.term.name}` : d.year.name} icon={ClipboardCheck} padded={false}>
            <DataTable
              caption="Registers by class"
              empty="No classes in this academic year."
              rows={d.classes}
              columns={[
                { key: 'name', header: 'Class', primary: true, render: (c) => <span className={styles.link}>{c.name}</span> },
                { key: 'expected', header: 'Students', align: 'right' },
                { key: 'present', header: 'Present', align: 'right' },
                { key: 'absent', header: 'Absent', align: 'right' },
                { key: 'late', header: 'Late', align: 'right' },
                { key: 'excused', header: 'Excused', align: 'right' },
                { key: 'rate', header: 'Rate', align: 'right', render: (c) => (c.taken ? rateText(c.rate) : <AttendanceStatusBadge status={null} />) },
                {
                  key: 'open',
                  header: '',
                  align: 'right',
                  render: (c) => (
                    <Button to={regLink(c.id)} size="sm" variant={c.taken ? 'ghost' : 'secondary'}>
                      {c.taken ? 'Open' : d.canManage && !c.archived ? 'Take register' : 'Open'}
                    </Button>
                  ),
                },
              ]}
            />
          </Card>

          <div className={styles.stack}>
            <Card title="Last 4 weeks" subtitle={`${d.period.label} to date: ${rateText(d.period.rate)} attendance over ${formatNumber(d.period.total)} marks`} icon={Activity}>
              <TrendChart
                title="Attendance per school day"
                items={d.trend.map((t) => ({ ...t, key: t.date, label: dayLabel(t.date), short: t.date.slice(8) }))}
              />
            </Card>
            <Card title="Recent activity" icon={ClipboardCheck}>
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
                <p className={styles.muted}>No registers saved yet.</p>
              )}
            </Card>
          </div>
        </div>

        <Card
          title={f.status ? `${ATTENDANCE_STATUS_LABELS[f.status]} · ${dayLabel(d.date)}` : `Absent, late and excused · ${dayLabel(d.date)}`}
          subtitle={`${d.students.length} student${d.students.length === 1 ? '' : 's'}`}
          icon={UserX}
          padded={false}
        >
          <DataTable
            caption="Students by attendance status"
            empty={s.total ? 'Nobody with this status on this day.' : 'No attendance recorded for this day yet.'}
            rows={d.students}
            columns={[
              {
                key: 'student',
                header: 'Student',
                primary: true,
                render: (r) => (
                  <span className={styles.cellMain}>
                    <Link className={styles.link} to={`/attendance/students/${r.student.id}`}>{r.student.name}</Link>
                    <span className={styles.small}>{r.student.admissionNumber}</span>
                  </span>
                ),
              },
              { key: 'class', header: 'Class', render: (r) => r.class.name },
              { key: 'status', header: 'Status', render: (r) => <AttendanceStatusBadge status={r.status} /> },
              { key: 'arrivalTime', header: 'Arrived', render: (r) => r.arrivalTime ?? '—' },
              { key: 'remark', header: 'Reason / comment', render: (r) => r.remark ?? '—' },
            ]}
          />
        </Card>
      </>
    );
  }

  return (
    <AttendancePageFrame
      actions={d?.canManage && <Button to="/attendance/register" variant="primary" icon={ClipboardCheck}>Take register</Button>}
    >
      {filters}
      {body}
    </AttendancePageFrame>
  );
}
