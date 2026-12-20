import { ChevronLeft, ChevronRight } from 'lucide-react';
import Button from '../../../components/common/Button.jsx';
import { cx } from '../../../utils/cx.js';
import { addDays, dayLabel, monthStart, weekStart } from '../useExamOptions.js';
import TimetableEntry from './TimetableEntry.jsx';
import styles from './TimetableCalendar.module.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthTitle = (iso) => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/**
 * Month or week grid of timetable entries.
 * view: 'month' | 'week'; anchor: a YYYY-MM-DD day in the period shown;
 * onAnchor(day) moves; onOpen(entry) opens an entry; today highlights a day.
 */
export default function TimetableCalendar({ entries, view, anchor, onAnchor, onOpen, today, showExam }) {
  const byDay = new Map();
  for (const e of entries) {
    if (!byDay.has(e.date)) byDay.set(e.date, []);
    byDay.get(e.date).push(e);
  }

  if (view === 'week') {
    const start = weekStart(anchor);
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const shown = days.filter((d, i) => i < 5 || byDay.has(d));
    return (
      <div className={styles.wrap}>
        <Header title={`Week of ${dayLabel(start)}`} onPrev={() => onAnchor(addDays(start, -7))} onNext={() => onAnchor(addDays(start, 7))} onToday={() => onAnchor(today)} />
        <ol className={styles.week} style={{ '--days': shown.length }}>
          {shown.map((d) => (
            <li key={d} className={cx(styles.weekDay, d === today && styles.today)}>
              <h3 className={styles.dayHead}>{dayLabel(d)}</h3>
              {(byDay.get(d) ?? []).length ? (
                <div className={styles.entries}>
                  {byDay.get(d).map((e) => <TimetableEntry key={e.id} entry={e} showExam={showExam} onOpen={onOpen ? () => onOpen(e) : undefined} />)}
                </div>
              ) : (
                <p className={styles.none}>No papers</p>
              )}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const first = monthStart(anchor);
  const gridStart = weekStart(first);
  const month = first.slice(0, 7);
  const nextMonth = addDays(first, 32).slice(0, 7) + '-01';
  const prevMonth = addDays(first, -1).slice(0, 7) + '-01';
  const weeks = [];
  for (let d = gridStart; d < nextMonth || weeks.length < 4; d = addDays(d, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
    if (weeks.length > 6) break;
  }
  return (
    <div className={styles.wrap}>
      <Header title={monthTitle(first)} onPrev={() => onAnchor(prevMonth)} onNext={() => onAnchor(nextMonth)} onToday={() => onAnchor(today)} />
      <table className={styles.month}>
        <caption className="sr-only">Examination timetable for {monthTitle(first)}</caption>
        <thead>
          <tr>{WEEKDAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((d) => {
                const list = byDay.get(d) ?? [];
                return (
                  <td key={d} className={cx(d.slice(0, 7) !== month && styles.outside, d === today && styles.today)}>
                    <span className={styles.date} aria-label={dayLabel(d)}>{Number(d.slice(8))}</span>
                    <div className={styles.entries}>
                      {list.slice(0, 4).map((e) => <TimetableEntry key={e.id} entry={e} compact onOpen={onOpen ? () => onOpen(e) : undefined} />)}
                      {list.length > 4 && (
                        <button type="button" className={styles.more} onClick={() => onAnchor(d, 'week')}>+{list.length - 4} more</button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Header({ title, onPrev, onNext, onToday }) {
  return (
    <div className={styles.header}>
      <h2 className={styles.title}>{title}</h2>
      <div className={styles.nav}>
        <Button size="sm" variant="ghost" iconOnly icon={ChevronLeft} aria-label="Previous" onClick={onPrev} />
        <Button size="sm" variant="secondary" onClick={onToday}>Today</Button>
        <Button size="sm" variant="ghost" iconOnly icon={ChevronRight} aria-label="Next" onClick={onNext} />
      </div>
    </div>
  );
}
