import { CalendarDays, Printer, RotateCcw } from 'lucide-react';
import { examService } from '../../services/examService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { timeAgo } from '../../utils/format.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import { dayLabel, durationText, rangeLabel } from './useExamOptions.js';
import styles from './Examinations.module.css';

/** Parents and students: the latest published timetable of each exam, only their own class's papers. */
export default function FamilyExams() {
  const res = useAsync(() => examService.published(), 'published');
  const d = res.data;

  let body;
  if (res.loading && !d) body = <LoadingSpinner block label="Loading exam timetables…" />;
  else if (res.error) {
    body = (
      <Notification type="error" title="Exam timetables could not be loaded">
        {res.error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={res.reload}>Try again</Button>
      </Notification>
    );
  } else if (!d.children.length) {
    body = (
      <EmptyState icon={CalendarDays} title="No students linked to your account">
        Exam timetables appear here once the school links your account to {d.isStudent ? 'your student record' : 'your children'}.
      </EmptyState>
    );
  } else if (!d.exams.length) {
    body = (
      <EmptyState icon={CalendarDays} title="No exam timetables yet">
        When the school publishes an examination timetable for {d.isStudent ? 'your class' : 'your children’s classes'}, it appears here and you get a notification.
      </EmptyState>
    );
  } else {
    const names = new Map(d.children.map((c) => [c.id, c]));
    body = (
      <div className={styles.family}>
        {d.exams.map((e) => (
          <Card
            key={e.id}
            title={e.name}
            subtitle={`${e.typeLabel} · ${e.term}, ${e.academicYear} · ${rangeLabel(e.startDate, e.endDate)}`}
            icon={CalendarDays}
            actions={
              <span className={styles.badges}>
                {e.cancelled ? <Badge tone="error" dot>Cancelled</Badge> : e.version > 1 ? <Badge tone="primary" dot>Updated</Badge> : <Badge tone="success" dot>Published</Badge>}
                <span className={styles.small}>Version {e.version} · {timeAgo(e.publishedAt)}</span>
              </span>
            }
          >
            <div className={styles.stack}>
              {e.cancelled && <Notification type="error" title="This examination was cancelled">{e.cancelReason}</Notification>}
              {e.description && <p className={styles.muted}>{e.description}</p>}
              {e.note && <Notification type="info">{e.note}</Notification>}
              {e.changes?.count > 0 && (
                <Notification type="warning" title="Changed in this version">
                  <ul className={styles.changes}>
                    {e.changes.moved.map((m) => <li key={m.paper}>{m.paper}: now {m.to} (was {m.from})</li>)}
                    {e.changes.added.map((a) => <li key={a}>Added: {a}</li>)}
                    {e.changes.removed.map((r) => <li key={r}>Removed: {r}</li>)}
                  </ul>
                </Notification>
              )}
              {e.children.map((c) => {
                const child = names.get(c.studentId);
                return (
                  <section key={c.studentId}>
                    {d.children.length > 1 && <h3 className={styles.muted}>{child?.name} · {child?.className}</h3>}
                    <table className={styles.familyTable}>
                      <caption className="sr-only">{e.name} timetable for {child?.name}</caption>
                      <thead>
                        <tr><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Subject</th><th scope="col">Paper</th><th scope="col">Duration</th><th scope="col">Venue</th></tr>
                      </thead>
                      <tbody>
                        {c.entries.map((x) => (
                          <tr key={x.paperId}>
                            <td>{dayLabel(x.date)}</td>
                            <td className={styles.num}>{x.startTime}–{x.endTime}</td>
                            <td><strong>{x.subject}</strong></td>
                            <td>Paper {x.paperNumber}</td>
                            <td>{durationText(x.durationMinutes)}</td>
                            <td>{x.venue ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      <PageHeader
        icon={CalendarDays}
        title="Exam timetables"
        description={d?.isStudent ? 'Your published examination timetables.' : 'Published examination timetables for your children.'}
        actions={d?.exams?.length > 0 && <Button icon={Printer} onClick={() => window.print()} className={styles.noPrint}>Print</Button>}
      />
      {body}
    </div>
  );
}
