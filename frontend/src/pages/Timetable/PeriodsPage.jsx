import { useState } from 'react';
import { Clock, Plus, Save, Trash2 } from 'lucide-react';
import { PERIOD_KINDS, PERIOD_KIND_LABELS, WEEKDAYS, WEEKDAY_LABELS } from '@smc/shared';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Switch from '../../components/common/Switch.jsx';
import TimetableFrame from './components/TimetableFrame.jsx';
import styles from './Timetable.module.css';

// A starting point the school edits; nothing here is a rule.
const EXAMPLE = [
  { name: 'Period 1', number: 1, kind: 'lesson', startTime: '08:00', endTime: '08:40' },
  { name: 'Period 2', number: 2, kind: 'lesson', startTime: '08:40', endTime: '09:20' },
  { name: 'Break', number: '', kind: 'break', startTime: '09:20', endTime: '09:40' },
  { name: 'Period 3', number: 3, kind: 'lesson', startTime: '09:40', endTime: '10:20' },
  { name: 'Period 4', number: 4, kind: 'lesson', startTime: '10:20', endTime: '11:00' },
  { name: 'Lunch', number: '', kind: 'lunch', startTime: '11:00', endTime: '12:00' },
  { name: 'Period 5', number: 5, kind: 'lesson', startTime: '12:00', endTime: '12:40' },
];
const toRow = (p) => ({ id: p.id ?? null, name: p.name, number: p.number ?? '', kind: p.kind, startTime: p.startTime, endTime: p.endTime, lessons: p.lessons ?? 0, key: p.id ?? `${p.name}-${Math.random()}` });
const addMinutes = (t, m) => {
  const [h, mm] = t.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + mm + m);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** The school day (periods, breaks, lunch …), school days and whether lessons need a room. */
export default function PeriodsPage() {
  const data = useAsync(() => timetableService.periods());
  const d = data.data;
  return (
    <TimetableFrame title="Periods & settings" description="Your school’s day: periods, breaks and lunch, the days lessons happen, and room rules. Every timetable uses these.">
      {data.loading && !d ? <LoadingSpinner block label="Loading…" /> : data.error ? <Notification type="error">{data.error.message}</Notification> : (
        <>
          <PeriodEditor key={`p-${JSON.stringify(d.periods.map((p) => p.id + p.startTime + p.name))}`} initial={d.periods} onSaved={data.reload} />
          <DaySettings key={`d-${d.schoolDays.join()}-${d.roomRequired}`} initial={d} onSaved={data.reload} />
        </>
      )}
    </TimetableFrame>
  );
}

function PeriodEditor({ initial, onSaved }) {
  const [rows, setRows] = useState(() => initial.map(toRow));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rows.map(({ key, lessons, ...r }) => r)) !== JSON.stringify(initial.map(toRow).map(({ key, lessons, ...r }) => r));
  const set = (i, k, v) => { setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x))); setNotice(null); };
  const add = () => {
    const last = [...rows].sort((a, b) => a.endTime.localeCompare(b.endTime)).pop();
    const start = last?.endTime ?? '08:00';
    const nextNo = Math.max(0, ...rows.map((r) => Number(r.number) || 0)) + 1;
    setRows([...rows, toRow({ name: `Period ${nextNo}`, number: nextNo, kind: 'lesson', startTime: start, endTime: addMinutes(start, 40) })]);
  };
  const save = async () => {
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const sorted = [...rows].sort((a, b) => a.startTime.localeCompare(b.startTime));
      await timetableService.savePeriods(sorted.map((r) => ({ id: r.id, name: r.name, number: r.number === '' ? null : Number(r.number), kind: r.kind, startTime: r.startTime, endTime: r.endTime })));
      setNotice('School day saved.');
      onSaved();
    } catch (err) {
      // Errors point at the sorted list; map them back to the rows on screen.
      const sorted = [...rows].sort((a, b) => a.startTime.localeCompare(b.startTime));
      const byRow = {};
      for (const [k, v] of Object.entries(err.details?.paths ?? {})) {
        const m = /^periods\.(\d+)\.(\w+)/.exec(k);
        if (m && sorted[Number(m[1])]) byRow[sorted[Number(m[1])].key] = `${v}`;
      }
      setErrors(byRow);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Periods" subtitle="The same every school day, in time order. Only Lesson periods take lessons; breaks, lunch and assembly show as bands on the timetable." icon={Clock}>
      <div className={styles.stack}>
        {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
        {error && <Notification type="error">{error}</Notification>}
        {!rows.length ? (
          <EmptyState compact icon={Clock} title="No periods yet" actions={<><Button variant="primary" icon={Plus} onClick={add}>Add a period</Button><Button variant="secondary" onClick={() => setRows(EXAMPLE.map(toRow))}>Start from an example day</Button></>}>
            The example is only a starting point: change the names and times to your school’s.
          </EmptyState>
        ) : (
          <>
            <div className={styles.periodRow} aria-hidden="true">
              {['Name', 'No.', 'Kind', 'Starts', 'Ends', 'Lessons', ''].map((h) => <span key={h} className={styles.periodHead}>{h}</span>)}
            </div>
            {rows.map((r, i) => (
              <div key={r.key} className={styles.periodRow}>
                <input className={styles.field} aria-label={`Name of period ${i + 1}`} maxLength={30} value={r.name} onChange={(e) => set(i, 'name', e.target.value)} />
                <input className={styles.field} aria-label={`Number of ${r.name}`} inputMode="numeric" value={r.number} onChange={(e) => set(i, 'number', e.target.value.replace(/\D/g, '').slice(0, 2))} />
                <select className={styles.field} aria-label={`Kind of ${r.name}`} value={r.kind} onChange={(e) => set(i, 'kind', e.target.value)}>
                  {PERIOD_KINDS.map((k) => <option key={k} value={k}>{PERIOD_KIND_LABELS[k]}</option>)}
                </select>
                <input className={styles.field} type="time" aria-label={`Start of ${r.name}`} value={r.startTime} onChange={(e) => set(i, 'startTime', e.target.value)} />
                <input className={styles.field} type="time" aria-label={`End of ${r.name}`} value={r.endTime} onChange={(e) => set(i, 'endTime', e.target.value)} />
                <span className={styles.small}>{r.lessons ? `${r.lessons} lesson${r.lessons === 1 ? '' : 's'}` : '—'}</span>
                <Button variant="ghost" size="sm" icon={Trash2} aria-label={`Remove ${r.name}`} disabled={r.lessons > 0} title={r.lessons ? 'Move or remove its lessons first' : undefined} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
                {errors[r.key] && <span className={styles.rowError}>{errors[r.key]}</span>}
              </div>
            ))}
            <div className={styles.actions}>
              <Button variant="secondary" size="sm" icon={Plus} onClick={add}>Add a period</Button>
            </div>
          </>
        )}
        <div className={styles.actions}>
          <Button variant="primary" icon={Save} loading={saving} disabled={!dirty} onClick={save}>Save periods</Button>
          {dirty && <Button variant="ghost" onClick={() => { setRows(initial.map(toRow)); setErrors({}); setError(null); }}>Undo changes</Button>}
        </div>
      </div>
    </Card>
  );
}

function DaySettings({ initial, onSaved }) {
  const [days, setDays] = useState(initial.schoolDays);
  const [roomRequired, setRoomRequired] = useState(initial.roomRequired);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await timetableService.saveSettings({ schoolDays: days, roomRequired });
      setNotice('Settings saved.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card title="School days and rooms">
      <div className={styles.stack}>
        {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
        {error && <Notification type="error">{error}</Notification>}
        <fieldset className={styles.days} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={styles.periodHead}>Days with lessons</legend>
          {WEEKDAYS.map((d) => <Checkbox key={d} label={WEEKDAY_LABELS[d]} checked={days.includes(d)} onChange={(e) => setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />)}
        </fieldset>
        <Switch label="Every lesson needs a room" hint="Off: lessons may be saved without a room (shown as “No room”)." checked={roomRequired} onChange={setRoomRequired} />
        <div className={styles.actions}><Button variant="primary" icon={Save} loading={saving} disabled={!days.length} onClick={save}>Save settings</Button></div>
      </div>
    </Card>
  );
}
