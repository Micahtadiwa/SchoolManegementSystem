import { Crown, Download, RotateCcw, Search, UserCheck } from 'lucide-react';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { downloadCsv } from '../../utils/csv.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import ExamPageFrame from './components/ExamPageFrame.jsx';
import { dayLabel, useUrlFilters } from './useExamOptions.js';
import styles from './Examinations.module.css';

const STATUS = { active: null, on_leave: 'On leave', suspended: 'Suspended' };

/**
 * /examinations/invigilators: staff and their invigilation duties in a period,
 * and who is free at a given time. Teachers see only their own duties.
 */
export default function InvigilatorsPage() {
  const [f, setF] = useUrlFilters(['from', 'to', 'date', 'start', 'end', 'q', 'show']);
  const slot = f.date && f.start && f.end ? { date: f.date, startTime: f.start, endTime: f.end } : {};
  const query = { from: f.from || undefined, to: f.to || undefined, ...slot };
  const res = useAsync(() => examService.invigilators(query), JSON.stringify(query));
  const d = res.data;
  const q = f.q.trim().toLowerCase();
  const staff = (d?.staff ?? [])
    .filter((s) => !q || s.name.toLowerCase().includes(q))
    .filter((s) => (f.show === 'duties' ? s.duties.length : f.show === 'free' ? s.available : true));
  const duties = staff.flatMap((s) => s.duties.map((x) => ({ ...x, id: `${s.id}-${x.sessionId}`, staff: s.name })));

  const exportCsv = () =>
    downloadCsv(
      'invigilation-duties.csv',
      [
        { header: 'Invigilator', value: (x) => x.staff },
        { header: 'Chief', value: (x) => (x.isChief ? 'Yes' : '') },
        { header: 'Date', value: (x) => x.date },
        { header: 'Start', value: (x) => x.startTime },
        { header: 'End', value: (x) => x.endTime },
        { header: 'Paper', value: (x) => x.label },
        { header: 'Classes', value: (x) => x.classes.join('; ') },
        { header: 'Venue', value: (x) => x.venue ?? '' },
        { header: 'Examination', value: (x) => x.exam.name },
      ],
      duties,
    );

  return (
    <ExamPageFrame
      title={d && !d.canManage ? 'My invigilation duties' : 'Invigilators'}
      description="Staff invigilate sittings; nobody can be in two sittings at the same time. Choose a time to see who is free."
      actions={<Button icon={Download} onClick={exportCsv} disabled={!duties.length}>Export duties</Button>}
    >
      <Card>
        <div className={styles.stack}>
          <div className={styles.toolbarFilters}>
            <Input label="Duties from" type="date" value={f.from || d?.from || ''} onChange={(e) => setF({ from: e.target.value })} />
            <Input label="To" type="date" value={f.to || d?.to || ''} onChange={(e) => setF({ to: e.target.value })} />
            {d?.canManage && <Input label="Search" icon={Search} value={f.q} onChange={(e) => setF({ q: e.target.value })} placeholder="Staff name" />}
            {d?.canManage && (
              <Select label="Show" value={f.show} onChange={(e) => setF({ show: e.target.value })} options={[{ value: '', label: 'All staff' }, { value: 'duties', label: 'With duties' }, { value: 'free', label: 'Free at the chosen time' }]} />
            )}
          </div>
          {d?.canManage && (
            <div className={styles.toolbarFilters}>
              <Input label="Who is free on" type="date" value={f.date} onChange={(e) => setF({ date: e.target.value })} />
              <Input label="From" type="time" value={f.start} onChange={(e) => setF({ start: e.target.value })} />
              <Input label="Until" type="time" value={f.end} onChange={(e) => setF({ end: e.target.value })} />
            </div>
          )}
        </div>
      </Card>

      {res.error ? (
        <Notification type="error" title="Invigilators could not be loaded">
          {res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button>
        </Notification>
      ) : !d ? (
        <LoadingSpinner block label="Loading invigilators…" />
      ) : (
        <>
          {d.canManage && (
            <Card title="Staff" subtitle={slot.date ? `Availability on ${dayLabel(slot.date)}, ${slot.startTime}–${slot.endTime}` : `${dayLabel(d.from)} to ${dayLabel(d.to)}`} icon={UserCheck} padded={false}>
              <DataTable
                caption="Staff and invigilation duties"
                empty="No staff match."
                rows={staff}
                columns={[
                  {
                    key: 'name',
                    header: 'Staff member',
                    primary: true,
                    render: (s) => (
                      <span className={styles.cellMain}>
                        <strong>{s.name}</strong>
                        <span className={styles.small}>{s.staffNumber} · {s.staffType === 'teaching' ? 'Teaching' : 'Support'}</span>
                      </span>
                    ),
                  },
                  { key: 'duties', header: 'Duties', align: 'right', render: (s) => s.duties.length },
                  { key: 'chief', header: 'As chief', align: 'right', render: (s) => s.duties.filter((x) => x.isChief).length },
                  {
                    key: 'available',
                    header: slot.date ? 'At that time' : 'Status',
                    render: (s) =>
                      STATUS[s.status] ? (
                        <Badge tone="accent" dot>{STATUS[s.status]}</Badge>
                      ) : slot.date ? (
                        s.busyWith.length ? <Badge tone="error" dot>Busy: {s.busyWith.join(', ')}</Badge> : <Badge tone="success" dot>Free</Badge>
                      ) : (
                        <Badge tone="success" dot>Active</Badge>
                      ),
                  },
                ]}
              />
            </Card>
          )}
          <Card title={d.canManage ? 'Duties' : 'My duties'} subtitle={`${duties.length} sitting${duties.length === 1 ? '' : 's'}`} icon={UserCheck} padded={false}>
            <DataTable
              caption="Invigilation duties"
              empty={d.canManage ? 'No duties in this period.' : 'You have no invigilation duties in this period.'}
              rows={duties}
              columns={[
                { key: 'date', header: 'Date', render: (x) => dayLabel(x.date) },
                { key: 'time', header: 'Time', render: (x) => <span className={styles.num}>{x.startTime}–{x.endTime}</span> },
                ...(d.canManage ? [{ key: 'staff', header: 'Invigilator', render: (x) => <span>{x.staff}{x.isChief && <> <Crown size={12} aria-label="Chief" /></>}</span> }] : []),
                { key: 'label', header: 'Paper', primary: true, render: (x) => <span className={styles.cellMain}><strong>{x.label}</strong><span className={styles.small}>{x.exam.name}</span></span> },
                { key: 'classes', header: 'Classes', render: (x) => x.classes.join(', ') },
                { key: 'venue', header: 'Venue', render: (x) => x.venue ?? '—' },
                ...(!d.canManage ? [{ key: 'chief', header: 'Role', render: (x) => (x.isChief ? 'Chief invigilator' : 'Invigilator') }] : []),
              ]}
            />
          </Card>
        </>
      )}
    </ExamPageFrame>
  );
}
