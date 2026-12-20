import { useState } from 'react';
import { Link } from 'react-router';
import { Download, Printer, RotateCcw } from 'lucide-react';
import { attendanceService } from '../../services/attendanceService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';
import { formatDate, formatNumber } from '../../utils/format.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import Select from '../../components/common/Select.jsx';
import AttendancePageFrame from './components/AttendancePageFrame.jsx';
import TrendChart from './components/TrendChart.jsx';
import { dayLabel, monthLabel, rateText, termOptions, useAttendanceOptions, useUrlFilters, yearOptions } from './useAttendanceOptions.js';
import styles from './Attendance.module.css';

const COUNT_COLS = [
  { key: 'present', header: 'Present', align: 'right' },
  { key: 'absent', header: 'Absent', align: 'right' },
  { key: 'late', header: 'Late', align: 'right' },
  { key: 'excused', header: 'Excused', align: 'right' },
  { key: 'total', header: 'Marks', align: 'right' },
  { key: 'rate', header: 'Rate', align: 'right', render: (r) => rateText(r.rate) },
];
const COUNT_CSV = [
  { header: 'Present', value: (r) => r.present },
  { header: 'Absent', value: (r) => r.absent },
  { header: 'Late', value: (r) => r.late },
  { header: 'Excused', value: (r) => r.excused },
  { header: 'Marks', value: (r) => r.total },
  { header: 'Attendance %', value: (r) => r.rate ?? '' },
];
const studentCols = (highlight) => [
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
  { key: 'className', header: 'Class', render: (r) => r.className ?? '—' },
  { key: highlight, header: highlight === 'absent' ? 'Absences' : 'Late arrivals', align: 'right', render: (r) => <strong>{r[highlight]}</strong> },
  { key: 'total', header: 'Days recorded', align: 'right' },
  { key: 'rate', header: 'Rate', align: 'right', render: (r) => rateText(r.rate) },
];
const studentCsv = [
  { header: 'Student', value: (r) => r.student.name },
  { header: 'Admission number', value: (r) => r.student.admissionNumber },
  { header: 'Class', value: (r) => r.className ?? '' },
  ...COUNT_CSV,
];

/** /attendance/reports: by class, day, week and month, and students to follow up. CSV export and print / PDF. */
export default function ReportsPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'from', 'to']);
  const [tab, setTab] = useState('classes');
  const opts = useAttendanceOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o?.yearId));
  const query = { academicYearId: f.year, termId: f.term, classId: f.class, from: f.from, to: f.to };
  const { data: r, error, loading, reload } = useAsync(() => attendanceService.reports(query), JSON.stringify(query));

  const views = r && {
    classes: { label: 'By class', rows: r.classes, columns: [{ key: 'name', header: 'Class', primary: true }, { key: 'days', header: 'Days', align: 'right' }, ...COUNT_COLS], csv: [{ header: 'Class', value: (x) => x.name }, { header: 'Days', value: (x) => x.days }, ...COUNT_CSV] },
    daily: { label: 'Daily', rows: r.daily.map((x) => ({ ...x, id: `${x.date}|${x.classId}` })), columns: [{ key: 'date', header: 'Date', primary: true, render: (x) => dayLabel(x.date) }, { key: 'className', header: 'Class' }, ...COUNT_COLS], csv: [{ header: 'Date', value: (x) => x.date }, { header: 'Class', value: (x) => x.className }, ...COUNT_CSV] },
    weekly: { label: 'Weekly', rows: r.weekly.map((x) => ({ ...x, id: x.weekStart })), columns: [{ key: 'weekStart', header: 'Week of', primary: true, render: (x) => dayLabel(x.weekStart) }, { key: 'days', header: 'Days', align: 'right' }, ...COUNT_COLS], csv: [{ header: 'Week starting', value: (x) => x.weekStart }, { header: 'Days', value: (x) => x.days }, ...COUNT_CSV] },
    monthly: { label: 'Monthly', rows: r.monthly.map((x) => ({ ...x, id: x.month })), columns: [{ key: 'month', header: 'Month', primary: true, render: (x) => monthLabel(x.month) }, { key: 'days', header: 'Days', align: 'right' }, ...COUNT_COLS], csv: [{ header: 'Month', value: (x) => x.month }, { header: 'Days', value: (x) => x.days }, ...COUNT_CSV] },
    absences: { label: `Frequent absences (${r.frequentAbsences.length})`, rows: r.frequentAbsences.map((x) => ({ ...x, id: x.student.id })), columns: studentCols('absent'), csv: studentCsv, note: `Students absent on ${r.thresholds.absences} or more days in this period.` },
    late: { label: `Repeated late arrivals (${r.repeatedLate.length})`, rows: r.repeatedLate.map((x) => ({ ...x, id: x.student.id })), columns: studentCols('late'), csv: studentCsv, note: `Students late on ${r.thresholds.late} or more days in this period.` },
  };
  const view = views?.[tab];

  const exportCsv = () => downloadCsv(`attendance-${tab}-${r.from}-to-${r.to}.csv`, view.csv, view.rows);

  let body;
  if (loading && !r) body = <LoadingSpinner block label="Building the report…" />;
  else if (error) {
    body = (
      <Notification type="error" title="The report could not be built">
        {error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reload}>Try again</Button>
      </Notification>
    );
  } else if (!r?.year) body = <EmptyState title="No academic year yet">Reports appear once registers have been taken.</EmptyState>;
  else {
    body = (
      <>
        <Card
          title={`${r.term ? `${r.year.name}, ${r.term.name}` : r.year.name} · ${formatDate(r.from)} to ${formatDate(r.to)}`}
          subtitle={`${formatNumber(r.totals.days)} school days recorded · ${formatNumber(r.totals.total)} marks · ${rateText(r.totals.rate)} attendance`}
        >
          <TrendChart
            title="Attendance per month"
            items={[...r.monthly].reverse().map((m) => ({ ...m, key: m.month, label: monthLabel(m.month), short: monthLabel(m.month).split(' ')[0] }))}
            emptyText="No attendance recorded in this period."
          />
        </Card>

        <Card padded={false}>
          <div className={styles.tabsBar}>
            <Tabs label="Report views" idPrefix="att-report" value={tab} onChange={setTab} tabs={Object.entries(views).map(([key, v]) => ({ key, label: v.label }))} />
          </div>
          <div id={`att-report-${tab}-panel`} role="tabpanel" aria-labelledby={`att-report-${tab}`}>
            {view.note && <p className={`${styles.muted} ${styles.tabsBar}`}>{view.note}</p>}
            <DataTable caption={view.label} rows={view.rows} columns={view.columns} empty="Nothing to show for this period." />
          </div>
        </Card>
      </>
    );
  }

  return (
    <AttendancePageFrame
      title="Attendance reports"
      description="Attendance by class, day, week and month, and the students to follow up."
      actions={
        view && (
          <div className={`${styles.actions} ${styles.noPrint}`}>
            <Button icon={Download} onClick={exportCsv} disabled={!view.rows.length}>Export CSV</Button>
            <Button variant="ghost" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>
          </div>
        )
      }
    >
      <Card className={styles.noPrint}>
        <div className={styles.filters}>
          <Select label="Academic year" value={f.year || o?.yearId || ''} options={yearOptions(o?.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '', from: '', to: '' })} disabled={!o?.years.length} />
          <Select label="Term" value={f.term} options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, from: '', to: '' })} disabled={!year} />
          <Select label="Class" value={f.class} options={[{ value: '', label: o?.scope === 'own_classes' ? 'All my classes' : 'All classes' }, ...(o?.classes ?? []).map((c) => ({ value: c.id, label: c.name }))]} onChange={(e) => setF({ class: e.target.value })} />
          <Input label="From" type="date" value={f.from || r?.from || ''} onChange={(e) => setF({ from: e.target.value })} />
          <Input label="To" type="date" value={f.to || r?.to || ''} onChange={(e) => setF({ to: e.target.value })} />
        </div>
      </Card>
      {body}
    </AttendancePageFrame>
  );
}
