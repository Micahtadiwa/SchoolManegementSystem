import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, Check, CheckCheck, Clock, RotateCcw, Save, ShieldCheck, Undo2, X } from 'lucide-react';
import { ATTENDANCE_STATUSES, ATTENDANCE_STATUS_LABELS, registerSaveSchema } from '@smc/shared';
import { attendanceService } from '../../services/attendanceService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { formatDateTime, todayIso } from '../../utils/format.js';
import { cx } from '../../utils/cx.js';
import Avatar from '../../components/common/Avatar.jsx';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import AttendancePageFrame from './components/AttendancePageFrame.jsx';
import { dayLabel, rateText, termOptions, useAttendanceOptions, useUrlFilters, yearOptions } from './useAttendanceOptions.js';
import styles from './Attendance.module.css';

const ICONS = { present: Check, absent: X, late: Clock, excused: ShieldCheck };
const EMPTY = { status: null, arrivalTime: '', remark: '' };
const markOf = (record) => (record ? { status: record.status, arrivalTime: record.arrivalTime ?? '', remark: record.remark ?? '' } : EMPTY);
const same = (a, b) => a.status === b.status && (a.status === 'late' ? a.arrivalTime : '') === (b.status === 'late' ? b.arrivalTime : '') && (a.status ? a.remark.trim() : '') === (b.status ? b.remark.trim() : '');
const clamp = (v, lo, hi) => (lo && v < lo ? lo : hi && v > hi ? hi : v);

/** Present / Absent / Late / Excused as four large toggle buttons (tap the chosen one again to unmark). */
function StatusPicker({ name, value, onChange, disabled }) {
  return (
    <div className={styles.picker} role="group" aria-label={`Attendance for ${name}`}>
      {ATTENDANCE_STATUSES.map((s) => {
        const Icon = ICONS[s];
        return (
          <button
            key={s}
            type="button"
            className={cx(styles.choice, styles[s])}
            aria-pressed={value === s}
            disabled={disabled}
            onClick={() => onChange(value === s ? null : s)}
          >
            <Icon size={15} aria-hidden="true" />
            {ATTENDANCE_STATUS_LABELS[s]}
          </button>
        );
      })}
    </div>
  );
}

/**
 * /attendance/register: choose year, term, class and date, then mark each
 * student. Nobody is marked automatically; only students whose mark changed
 * are sent when saving.
 */
export default function RegisterPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'date']);
  const opts = useAttendanceOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o?.yearId));
  const term = year?.terms.find((t) => t.id === f.term);
  const lo = term?.startDate ?? year?.startDate;
  const hi = [term?.endDate ?? year?.endDate, o?.today ?? todayIso()].filter(Boolean).sort()[0];
  const date = f.date || (year ? clamp(o?.today ?? todayIso(), lo, hi) : '');
  const classes = o?.classes ?? [];
  const cls = classes.find((c) => c.id === f.class);

  const reg = useAsync(() => (cls && date ? attendanceService.register(cls.id, date) : Promise.resolve(null)), `${cls?.id ?? ''}|${date}`);
  const register = reg.data;

  const [marks, setMarks] = useState({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [errors, setErrors] = useState({});

  const original = useMemo(() => Object.fromEntries((register?.students ?? []).map((s) => [s.id, markOf(s.record)])), [register]);
  useEffect(() => {
    setMarks(original);
    setErrors({});
  }, [original]);

  // Pick the only class straight away (a teacher with one class).
  useEffect(() => {
    if (!f.class && classes.length === 1) setF({ class: classes[0].id });
  }, [f.class, classes, setF]);

  const students = register?.students ?? [];
  const editable = Boolean(register?.editable);
  const changedIds = students.filter((s) => marks[s.id] && !same(marks[s.id], original[s.id] ?? EMPTY)).map((s) => s.id);
  const tally = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 };
  for (const s of students) {
    if (s.otherClass) continue;
    const st = marks[s.id]?.status;
    tally[st ?? 'unmarked'] += 1;
  }

  const setMark = (id, change) => {
    setMarks((m) => ({ ...m, [id]: { ...(m[id] ?? EMPTY), ...change } }));
    setStatus(null);
  };
  const markAll = (onlyUnmarked) =>
    setMarks((m) =>
      Object.fromEntries(
        students.map((s) => {
          const cur = m[s.id] ?? EMPTY;
          if (s.otherClass || (onlyUnmarked && cur.status)) return [s.id, cur];
          return [s.id, { ...cur, status: 'present', arrivalTime: '', remark: cur.status === 'present' ? cur.remark : '' }];
        }),
      ),
    );

  async function save() {
    const body = {
      classId: cls.id,
      date,
      records: changedIds.map((id) => ({ studentId: id, status: marks[id].status, arrivalTime: marks[id].arrivalTime, remark: marks[id].remark })),
    };
    const check = registerSaveSchema.safeParse(body);
    if (!check.success) {
      const errs = {};
      for (const issue of check.error.issues) if (issue.path[0] === 'records') errs[body.records[issue.path[1]]?.studentId] = issue.message;
      setErrors(errs);
      setStatus({ type: 'error', text: 'Please fix the highlighted students.' });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const res = await attendanceService.saveRegister(check.data);
      const { created, updated, cleared } = res.saved;
      const parts = [created && `${created} marked`, updated && `${updated} changed`, cleared && `${cleared} cleared`].filter(Boolean);
      const notified = res.notified ? ` ${res.notified} parent notification${res.notified === 1 ? '' : 's'} sent.` : '';
      reg.reload();
      setStatus({ type: 'success', text: `Register saved: ${parts.join(', ') || 'no changes'}.${notified}` });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const header = (
    <Card>
      <div className={styles.filters}>
        <Select label="Academic year" value={f.year || o?.yearId || ''} options={yearOptions(o?.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '', date: '' })} disabled={!o?.years.length} />
        <Select label="Term" value={f.term} options={termOptions(year, 'Any term')} onChange={(e) => setF({ term: e.target.value, date: '' })} disabled={!year} />
        <Select
          label="Class"
          placeholder={classes.length ? 'Choose a class' : 'No classes'}
          value={f.class}
          options={classes.map((c) => ({ value: c.id, label: `${c.name} (${c.students})`, group: c.level?.name }))}
          onChange={(e) => setF({ class: e.target.value })}
          disabled={!classes.length}
        />
        <Input label="Date" type="date" value={date} min={lo} max={hi} onChange={(e) => setF({ date: e.target.value })} disabled={!year} />
      </div>
    </Card>
  );

  let body = null;
  if (opts.loading && !o) body = <LoadingSpinner block label="Loading classes…" />;
  else if (opts.error) body = <Notification type="error" title="Classes could not be loaded">{opts.error.message}</Notification>;
  else if (!year) body = <EmptyState icon={CalendarDays} title="No academic year yet">An administrator creates years and classes under Classes &amp; Subjects.</EmptyState>;
  else if (!classes.length) {
    body = (
      <EmptyState icon={CalendarDays} title={o.scope === 'own_classes' ? 'You have no classes in this year' : 'No classes in this year'}>
        {o.scope === 'own_classes' ? 'Teachers take the register for classes they teach. Ask an administrator to assign you as class teacher or subject teacher.' : 'Create classes under Classes & Subjects first.'}
      </EmptyState>
    );
  } else if (!cls) body = <p className={styles.muted}>Choose a class to open its register.</p>;
  else if (reg.loading && !register) body = <LoadingSpinner block label="Loading the register…" />;
  else if (reg.error) {
    body = (
      <Notification type="error" title="The register could not be loaded">
        {reg.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reg.reload}>Try again</Button>
      </Notification>
    );
  } else if (register) {
    body = (
      <>
        {!editable && register.readOnlyReason && <Notification type="info" title="Read-only">{register.readOnlyReason}</Notification>}
        {register.isWeekend && <Notification type="info" title={`${dayLabel(date)} is a weekend`}>Check the date before saving.</Notification>}
        {status && <Notification type={status.type} title={status.type === 'success' ? 'Saved' : 'Not saved'} onClose={() => setStatus(null)}>{status.text}</Notification>}

        <Card
          title={`${register.class.name} · ${dayLabel(date)}`}
          subtitle={[register.term?.name, register.class.classTeacher && `Class teacher: ${register.class.classTeacher}`, register.lastSaved && `Last saved ${formatDateTime(register.lastSaved.at)}${register.lastSaved.by ? ` by ${register.lastSaved.by}` : ''}`].filter(Boolean).join(' · ')}
          padded={false}
        >
          {students.length === 0 ? (
            <EmptyState compact icon={CalendarDays} title="No students in this class">Students admitted after {dayLabel(date)} are not listed.</EmptyState>
          ) : (
            <>
              <div className={styles.bulk}>
                <div className={styles.tally} aria-live="polite">
                  <Badge tone="success" dot>Present {tally.present}</Badge>
                  <Badge tone="error" dot>Absent {tally.absent}</Badge>
                  <Badge tone="accent" dot>Late {tally.late}</Badge>
                  <Badge tone="primary" dot>Excused {tally.excused}</Badge>
                  <Badge>Not marked {tally.unmarked}</Badge>
                </div>
                {editable && (
                  <div className={styles.actions}>
                    <Button size="sm" icon={CheckCheck} onClick={() => markAll(true)} disabled={!tally.unmarked}>Unmarked → present</Button>
                    <Button size="sm" variant="ghost" onClick={() => markAll(false)}>All present</Button>
                  </div>
                )}
              </div>
              <ul className={styles.register}>
                {students.map((s) => {
                  const m = marks[s.id] ?? EMPTY;
                  const changed = changedIds.includes(s.id);
                  const needsReason = m.status && m.status !== 'present';
                  return (
                    <li key={s.id} className={cx(styles.student, changed && styles.changed)}>
                      <div className={styles.who}>
                        <Avatar person={{ name: s.name }} size={34} />
                        <span className={styles.cellMain}>
                          <strong>{s.name}</strong>
                          <span className={styles.small}>
                            {s.admissionNumber}
                            {s.archived && ' · left school'}
                            {changed && ' · changed'}
                          </span>
                        </span>
                      </div>
                      {s.otherClass ? (
                        <span className={styles.small}>Already marked in {s.otherClass} for this day.</span>
                      ) : (
                        <StatusPicker name={s.name} value={m.status} disabled={!editable || saving} onChange={(v) => setMark(s.id, { status: v })} />
                      )}
                      {needsReason && !s.otherClass && (
                        <div className={cx(styles.extra, m.status !== 'late' && styles.extraWide)}>
                          {m.status === 'late' && (
                            <Input label="Time arrived" type="time" value={m.arrivalTime} disabled={!editable || saving} onChange={(e) => setMark(s.id, { arrivalTime: e.target.value })} />
                          )}
                          <Input
                            label={m.status === 'late' ? 'Reason for being late' : m.status === 'excused' ? 'Reason excused' : 'Reason for absence'}
                            value={m.remark}
                            maxLength={255}
                            placeholder="Optional"
                            disabled={!editable || saving}
                            error={errors[s.id]}
                            onChange={(e) => setMark(s.id, { remark: e.target.value })}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>

        {editable && students.length > 0 && (
          <div className={styles.saveBar}>
            <span className={styles.muted}>
              {changedIds.length ? `${changedIds.length} unsaved change${changedIds.length === 1 ? '' : 's'}` : 'No unsaved changes'}
              {tally.unmarked ? ` · ${tally.unmarked} not marked` : ''} · rate {rateText(register.summary.rate)}
            </span>
            <div className={styles.actions}>
              <Button variant="ghost" icon={Undo2} onClick={() => setMarks(original)} disabled={!changedIds.length || saving}>Undo changes</Button>
              <Button variant="primary" icon={Save} onClick={save} loading={saving} loadingText="Saving…" disabled={!changedIds.length}>
                {register.lastSaved ? 'Update register' : 'Save register'}
              </Button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <AttendancePageFrame title="Class register" description="Mark each student present, absent, late or excused, then save. Unmarked students are never counted as present.">
      {header}
      {body}
      {register && <p className={styles.small}><Link className={styles.link} to={`/attendance?year=${year?.id ?? ''}&class=${cls?.id ?? ''}&date=${date}`}>See this class on the dashboard</Link></p>}
    </AttendancePageFrame>
  );
}
