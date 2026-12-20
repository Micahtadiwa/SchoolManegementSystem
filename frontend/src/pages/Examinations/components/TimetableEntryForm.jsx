import { useEffect, useMemo, useState } from 'react';
import { CalendarX, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { minutesToTime, scheduleSchema, slotMinutes, timeToMinutes, zodErrorPaths } from '@smc/shared';
import { examService } from '../../../services/examService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import Button from '../../../components/common/Button.jsx';
import Checkbox from '../../../components/common/Checkbox.jsx';
import Input from '../../../components/common/Input.jsx';
import Modal from '../../../components/common/Modal.jsx';
import Notification from '../../../components/common/Notification.jsx';
import Select from '../../../components/common/Select.jsx';
import ConflictWarning from './ConflictWarning.jsx';
import InvigilatorAssignment from './InvigilatorAssignment.jsx';
import { durationText, paperName } from '../useExamOptions.js';
import styles from './ExamForms.module.css';

const fromPaper = (p) => ({
  date: p.date ?? '',
  startTime: p.startTime ?? '',
  endTime: p.endTime ?? '',
  sessions: p.sessions.length
    ? p.sessions.map((s) => ({ venueId: s.venue?.id ?? '', classIds: s.classes.map((c) => c.id), invigilators: s.invigilators.map((i) => ({ staffId: i.staffId, isChief: i.isChief })), notes: s.notes ?? '' }))
    : [{ venueId: '', classIds: p.classes.map((c) => c.id), invigilators: [], notes: '' }],
});

/**
 * Add / edit a timetable entry: the paper's date and time and its sittings
 * (venue, the classes seated there, invigilators). The API refuses clashes
 * (class, venue, invigilator, duration, dates) and returns warnings.
 */
export default function TimetableEntryForm({ open, onClose, exam, paper, options, onSaved }) {
  const [form, setForm] = useState(() => fromPaper(paper));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(null);
  const [venueDay, setVenueDay] = useState(null);

  const edit = (fn) => {
    setForm(fn);
    setCheck(null);
  };
  const setSlot = (k, v) =>
    edit((f) => {
      const next = { ...f, [k]: v };
      if (k === 'startTime' && paper.durationMinutes && timeToMinutes(v) != null) next.endTime = minutesToTime(Math.min(timeToMinutes(v) + paper.durationMinutes, 23 * 60 + 59));
      return next;
    });
  const setSession = (i, k, v) => edit((f) => ({ ...f, sessions: f.sessions.map((s, n) => (n === i ? { ...s, [k]: v } : s)) }));

  // Who is busy and which venues are booked at this time (for the pickers).
  const slotReady = form.date && timeToMinutes(form.startTime) != null && timeToMinutes(form.endTime) != null;
  useEffect(() => {
    if (!slotReady) return undefined;
    let live = true;
    Promise.all([examService.invigilators({ date: form.date, startTime: form.startTime, endTime: form.endTime, from: form.date, to: form.date, paperId: paper.id }), examService.venues(form.date)])
      .then(([inv, ven]) => {
        if (!live) return;
        setBusy(new Map(inv.staff.filter((s) => s.busyWith.length).map((s) => [s.id, s.busyWith])));
        setVenueDay(ven.venues);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slotReady, form.date, form.startTime, form.endTime, paper.id]);

  const seats = useMemo(() => new Map(options.classes.map((c) => [c.id, c.students])), [options.classes]);
  const overlaps = (b) => slotReady && b.paperId !== paper.id && b.startTime < form.endTime && form.startTime < b.endTime;
  const venueOptions = options.venues
    .filter((v) => v.isActive || form.sessions.some((s) => s.venueId === v.id))
    .map((v) => {
      const booked = venueDay?.find((x) => x.id === v.id)?.bookings.filter(overlaps) ?? [];
      return { value: v.id, label: `${v.name} (${v.code}, ${v.capacity} seats)${booked.length ? ` · booked: ${booked.map((b) => b.label).join(', ')}` : ''}` };
    });
  const seated = new Set(form.sessions.flatMap((s) => s.classIds));
  const unseated = paper.classes.filter((c) => !seated.has(c.id));
  const mins = slotMinutes(form.startTime, form.endTime);

  const body = () => ({ ...form, sessions: form.sessions.map((s) => ({ ...s, venueId: s.venueId || null })) });

  async function onCheck() {
    const parsed = scheduleSchema.safeParse(body());
    if (!parsed.success) return setErrors(zodErrorPaths(parsed.error));
    setErrors({});
    try {
      setCheck(await examService.check(exam.id, { paperId: paper.id, date: parsed.data.date, startTime: parsed.data.startTime, endTime: parsed.data.endTime, sessions: parsed.data.sessions }));
    } catch (err) {
      setError(err.message);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const parsed = scheduleSchema.safeParse(body());
    if (!parsed.success) return setErrors(zodErrorPaths(parsed.error));
    setErrors({});
    setSaving(true);
    try {
      const res = await examService.schedule(paper.id, parsed.data);
      onSaved(res.paper, res.warnings);
    } catch (err) {
      if (err.code === 'EXAM_CONFLICT') setCheck(err.details);
      else {
        setErrors(fieldErrorsFrom(err));
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function unschedule() {
    setSaving(true);
    try {
      onSaved(await examService.unschedule(paper.id), []);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      size="lg"
      title={`${paper.date ? 'Edit' : 'Add'} timetable entry · ${paperName(paper)}`}
      description={`${paper.level.name} · ${paper.classes.map((c) => c.name).join(', ')} · ${durationText(paper.durationMinutes)} · ${exam.startDate} to ${exam.endDate}`}
      footer={
        <>
          {paper.date && <Button variant="ghost" icon={CalendarX} onClick={unschedule} disabled={saving}>Remove from timetable</Button>}
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="secondary" icon={ShieldCheck} onClick={onCheck} disabled={saving}>Check clashes</Button>
          <Button type="submit" form="entry-form" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save entry</Button>
        </>
      }
    >
      <form id="entry-form" onSubmit={submit} noValidate className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.grid3}>
          <Input label="Date" required type="date" min={exam.startDate} max={exam.endDate} value={form.date} error={errors.date} onChange={(e) => setSlot('date', e.target.value)} />
          <Input label="Start time" required type="time" value={form.startTime} error={errors.startTime} onChange={(e) => setSlot('startTime', e.target.value)} />
          <Input label="End time" required type="time" value={form.endTime} error={errors.endTime} onChange={(e) => setSlot('endTime', e.target.value)} hint={mins > 0 ? `${durationText(mins)}${paper.durationMinutes && mins < paper.durationMinutes ? ' (shorter than the paper)' : ''}` : undefined} />
        </div>

        {form.sessions.map((s, i) => {
          const candidates = s.classIds.reduce((n, c) => n + (seats.get(c) ?? 0), 0);
          const cap = options.venues.find((v) => v.id === s.venueId)?.capacity;
          return (
            <fieldset key={i} className={styles.fieldset}>
              <legend>Sitting {i + 1}</legend>
              <div className={styles.sessionHead}>
                <p className={styles.summary}>
                  <span>{candidates} candidate{candidates === 1 ? '' : 's'}</span>
                  {cap != null && <span>{cap} seats{candidates > cap ? ' · too small' : ''}</span>}
                </p>
                {form.sessions.length > 1 && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => edit((f) => ({ ...f, sessions: f.sessions.filter((_, n) => n !== i) }))}>Remove sitting</Button>}
              </div>
              <Select label="Venue" placeholder="No venue yet" value={s.venueId} options={venueOptions} onChange={(e) => setSession(i, 'venueId', e.target.value)} />
              <div>
                <span className={styles.muted}>Classes seated here</span>
                {errors[`sessions.${i}.classIds`] && <p className={styles.error} role="alert">{errors[`sessions.${i}.classIds`]}</p>}
                <div className={styles.checks}>
                  {paper.classes.map((c) => {
                    const elsewhere = form.sessions.some((x, n) => n !== i && x.classIds.includes(c.id));
                    return (
                      <Checkbox
                        key={c.id}
                        label={`${c.name}${elsewhere ? ' (in another sitting)' : ''}`}
                        checked={s.classIds.includes(c.id)}
                        disabled={elsewhere}
                        onChange={() => setSession(i, 'classIds', s.classIds.includes(c.id) ? s.classIds.filter((x) => x !== c.id) : [...s.classIds, c.id])}
                      />
                    );
                  })}
                </div>
              </div>
              <InvigilatorAssignment
                value={s.invigilators}
                onChange={(v) => setSession(i, 'invigilators', v)}
                staff={options.staff}
                busy={busy}
                takenElsewhere={form.sessions.filter((_, n) => n !== i).flatMap((x) => x.invigilators.map((v) => v.staffId))}
              />
              <Input label="Notes" maxLength={300} value={s.notes} onChange={(e) => setSession(i, 'notes', e.target.value)} />
            </fieldset>
          );
        })}
        {errors.sessions && <p className={styles.error} role="alert">{errors.sessions}</p>}
        {unseated.length > 0 && (
          <div className={styles.sessionHead}>
            <p className={styles.muted}>Not seated yet: {unseated.map((c) => c.name).join(', ')}</p>
            <Button size="sm" icon={Plus} onClick={() => edit((f) => ({ ...f, sessions: [...f.sessions, { venueId: '', classIds: unseated.map((c) => c.id), invigilators: [], notes: '' }] }))}>Add a sitting in another venue</Button>
          </div>
        )}
        <ConflictWarning conflicts={check?.conflicts} warnings={check?.warnings} checked={Boolean(check)} />
      </form>
    </Modal>
  );
}
