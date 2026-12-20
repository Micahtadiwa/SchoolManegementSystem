import { useState } from 'react';
import { AlertTriangle, Coffee, DoorOpen, GripVertical, Plus, UserRound, Users, UtensilsCrossed } from 'lucide-react';
import { WEEKDAY_LABELS, WEEKDAY_SHORT } from '@smc/shared';
import { cx } from '../../../utils/cx.js';
import styles from './TimetableGrid.module.css';

const BAND_ICON = { break: Coffee, lunch: UtensilsCrossed };

/**
 * Weekly timetable: days as columns, periods as rows (breaks, lunch and other
 * non-teaching periods as full-width bands). On phones it becomes a list per day.
 *
 * - mode: 'class' (card shows teacher), 'teacher' (shows class), 'room' (shows class + teacher)
 * - editable: empty lesson cells get an "Add" button, cards open onLessonClick, and
 *   cards can be dragged to another lesson cell (onMove(lesson, day, periodId));
 *   the API checks every move, so dragging can't skip the clash rules.
 * - problemIds: lessons to flag (e.g. publication problems)
 */
export default function TimetableGrid({ periods, days, lessons, mode = 'class', editable = false, onAdd, onLessonClick, onMove, problemIds, busyId }) {
  const [dragId, setDragId] = useState(null);
  const [overKey, setOverKey] = useState(null);
  const at = new Map();
  for (const l of lessons) at.set(`${l.day}|${l.periodId}`, [...(at.get(`${l.day}|${l.periodId}`) ?? []), l]);
  const problems = problemIds ?? new Set();

  if (!periods.length) return <p className={styles.empty}>No periods are set up yet. An administrator adds them under Periods &amp; settings.</p>;

  const card = (l) => (
    <LessonCard
      key={l.id}
      lesson={l}
      mode={mode}
      problem={problems.has(l.id)}
      busy={busyId === l.id}
      editable={editable}
      onClick={onLessonClick ? () => onLessonClick(l) : undefined}
      onDragStart={editable && onMove ? (e) => { setDragId(l.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id); } : undefined}
      onDragEnd={() => { setDragId(null); setOverKey(null); }}
    />
  );

  const drop = (day, period) => (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    setDragId(null);
    setOverKey(null);
    const lesson = lessons.find((l) => l.id === id);
    if (lesson && (lesson.day !== day || lesson.periodId !== period.id)) onMove(lesson, day, period.id);
  };

  return (
    <>
      <div className={styles.scroller}>
        <table className={styles.grid} style={{ '--days': days.length }}>
          <thead>
            <tr>
              <th scope="col" className={styles.corner}>Period</th>
              {days.map((d) => <th key={d} scope="col"><span className={styles.dayLong}>{WEEKDAY_LABELS[d]}</span><span className={styles.dayShort}>{WEEKDAY_SHORT[d]}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => {
              const head = (
                <th scope="row" className={styles.periodHead}>
                  <strong>{p.name}</strong>
                  <span>{p.startTime}–{p.endTime}</span>
                </th>
              );
              if (p.kind !== 'lesson') {
                const Icon = BAND_ICON[p.kind];
                return (
                  <tr key={p.id} className={styles.bandRow} data-kind={p.kind}>
                    {head}
                    <td colSpan={days.length} className={styles.band}>{Icon && <Icon size={14} aria-hidden="true" />} {p.kindLabel}</td>
                  </tr>
                );
              }
              return (
                <tr key={p.id}>
                  {head}
                  {days.map((d) => {
                    const key = `${d}|${p.id}`;
                    const here = at.get(key) ?? [];
                    return (
                      <td
                        key={d}
                        className={cx(styles.cell, overKey === key && styles.over, !here.length && styles.free)}
                        onDragOver={editable && onMove && dragId ? (e) => { e.preventDefault(); setOverKey(key); } : undefined}
                        onDragLeave={() => overKey === key && setOverKey(null)}
                        onDrop={editable && onMove ? drop(d, p) : undefined}
                      >
                        {here.length ? here.map(card) : editable && onAdd ? (
                          <button type="button" className={styles.add} onClick={() => onAdd(d, p)} aria-label={`Add a lesson on ${WEEKDAY_LABELS[d]}, ${p.name}`}>
                            <Plus size={14} aria-hidden="true" /> <span>Add</span>
                          </button>
                        ) : <span className={styles.freeText} aria-label="Free">—</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Phones: one list per day. */}
      <div className={styles.list}>
        {days.map((d) => (
          <section key={d} className={styles.listDay}>
            <h3>{WEEKDAY_LABELS[d]}</h3>
            <ol>
              {periods.map((p) => {
                const here = at.get(`${d}|${p.id}`) ?? [];
                return (
                  <li key={p.id} data-kind={p.kind}>
                    <span className={styles.listTime}><strong>{p.name}</strong>{p.startTime}–{p.endTime}</span>
                    <span className={styles.listBody}>
                      {p.kind !== 'lesson' ? <em>{p.kindLabel}</em> : here.length ? here.map(card) : editable && onAdd ? (
                        <button type="button" className={styles.add} onClick={() => onAdd(d, p)}><Plus size={14} aria-hidden="true" /> Add lesson</button>
                      ) : <span className={styles.freeText}>Free</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
}

function LessonCard({ lesson: l, mode, problem, busy, editable, onClick, onDragStart, onDragEnd }) {
  const lines = [];
  if (mode !== 'class') lines.push({ icon: Users, text: l.className });
  if (mode !== 'teacher') lines.push({ icon: UserRound, text: l.teacher?.name ?? 'No teacher', muted: !l.teacher });
  if (mode !== 'room') lines.push({ icon: DoorOpen, text: l.room ? l.room.name : 'No room', muted: !l.room });
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={cx(styles.card, problem && styles.problem, busy && styles.busy, editable && styles.editableCard)}
      onClick={onClick}
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      title={`${l.subject.name}${l.teacher ? ` · ${l.teacher.name}` : ''}${l.room ? ` · ${l.room.name}` : ''}`}
    >
      <span className={styles.subject}>
        {problem && <AlertTriangle size={12} aria-label="Problem" />}
        {l.subject.name}
        {onDragStart && <GripVertical size={12} className={styles.grip} aria-hidden="true" />}
      </span>
      {lines.map(({ icon: Icon, text, muted }, i) => (
        <span key={i} className={cx(styles.meta, muted && styles.metaMuted)}><Icon size={11} aria-hidden="true" />{text}</span>
      ))}
    </Tag>
  );
}
