import { Link, useParams } from 'react-router';
import { ArrowLeft, CalendarCheck, Clock, Percent, RotateCcw, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { ATTENDANCE_STAFF_ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { attendanceService } from '../../services/attendanceService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DashboardCard from '../../components/common/DashboardCard.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Select from '../../components/common/Select.jsx';
import AttendanceStatusBadge from './components/AttendanceStatusBadge.jsx';
import TrendChart from './components/TrendChart.jsx';
import { monthLabel, rateText, termOptions, useUrlFilters, yearOptions } from './useAttendanceOptions.js';
import styles from './Attendance.module.css';

/**
 * /attendance/students/:id: one student's attendance. Staff in scope, the
 * student's linked parents and the student themselves (the API checks).
 */
export default function StudentAttendancePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const isStaff = ATTENDANCE_STAFF_ROLES.includes(user?.role);
  const [f, setF] = useUrlFilters(['year', 'term', 'from', 'to']);
  const query = { academicYearId: f.year, termId: f.term, from: f.from, to: f.to };
  const { data: h, error, loading, reload } = useAsync(() => attendanceService.student(id, query), `${id}|${JSON.stringify(query)}`);

  const back = (
    <Button to="/attendance" variant="ghost" icon={ArrowLeft}>
      {isStaff ? 'Attendance' : 'My attendance'}
    </Button>
  );

  if (loading && !h) return <LoadingSpinner block label="Loading attendance…" />;
  if (error) {
    return (
      <div className={styles.stack}>
        {back}
        <Notification type="error" title="Attendance could not be loaded">
          {error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reload}>Try again</Button>
        </Notification>
      </div>
    );
  }

  const s = h.summary;
  return (
    <div className={styles.stack}>
      <PageHeader
        icon={CalendarCheck}
        title={h.student.name}
        description={[h.student.admissionNumber, h.student.className, h.year?.name].filter(Boolean).join(' · ')}
        actions={
          <div className={styles.actions}>
            {back}
            {isStaff && <Button to={`/students/${h.student.id}`} variant="secondary">Student profile</Button>}
          </div>
        }
      />

      {!h.year ? (
        <Notification type="info" title="No attendance yet">This student has no class enrolment, so no attendance has been taken.</Notification>
      ) : (
        <>
          <Card>
            <div className={styles.filters}>
              <Select label="Academic year" value={h.year.id} options={yearOptions(h.years)} onChange={(e) => setF({ year: e.target.value, term: '', from: '', to: '' })} />
              <Select label="Term" value={f.term} options={termOptions(h.years.find((y) => y.id === h.year.id))} onChange={(e) => setF({ term: e.target.value, from: '', to: '' })} />
              <Input label="From" type="date" value={f.from || h.from} onChange={(e) => setF({ from: e.target.value })} />
              <Input label="To" type="date" value={f.to || h.to} onChange={(e) => setF({ to: e.target.value })} />
            </div>
          </Card>

          <div className={styles.stats}>
            <DashboardCard icon={CalendarCheck} label="Days recorded" value={formatNumber(s.total)} tone="neutral" />
            <DashboardCard icon={UserCheck} label="Present" value={formatNumber(s.present)} tone="success" />
            <DashboardCard icon={UserX} label="Absent" value={formatNumber(s.absent)} tone="accent" />
            <DashboardCard icon={Clock} label="Late" value={formatNumber(s.late)} tone="accent" />
            <DashboardCard icon={ShieldCheck} label="Excused" value={formatNumber(s.excused)} tone="primary" />
            <DashboardCard icon={Percent} label="Attendance" value={rateText(s.rate)} note="Present + late, of days recorded" tone="primary" />
          </div>

          <Card title="Trend by month" subtitle={`${formatDate(h.from)} to ${formatDate(h.to)}`}>
            <TrendChart title="Attendance per month" items={h.trend.map((t) => ({ ...t, key: t.month, label: monthLabel(t.month), short: monthLabel(t.month).split(' ')[0] }))} />
          </Card>

          <Card title="History by date" subtitle={`${h.records.length} day${h.records.length === 1 ? '' : 's'}`} padded={false}>
            <DataTable
              caption="Attendance history"
              empty="No attendance recorded in this period."
              rows={h.records}
              columns={[
                { key: 'date', header: 'Date', primary: true, render: (r) => formatDate(r.date) },
                { key: 'status', header: 'Status', render: (r) => <AttendanceStatusBadge status={r.status} /> },
                { key: 'arrivalTime', header: 'Arrived', render: (r) => r.arrivalTime ?? '—' },
                { key: 'remark', header: 'Reason / comment', render: (r) => r.remark ?? '—' },
                { key: 'class', header: 'Class', render: (r) => r.class?.name },
                ...(isStaff
                  ? [{ key: 'by', header: 'Recorded by', render: (r) => <span className={styles.small}>{r.updatedBy ?? r.recordedBy ?? '—'}{r.updatedBy && r.recordedBy && r.updatedBy !== r.recordedBy ? ` (first: ${r.recordedBy})` : ''}</span> }]
                  : []),
              ]}
            />
          </Card>
        </>
      )}
      {isStaff && <p className={styles.small}><Link className={styles.link} to="/attendance/reports">Class attendance reports</Link></p>}
    </div>
  );
}
