import { useState } from 'react';
import { CalendarDays, Printer, RotateCcw } from 'lucide-react';
import { ROLES } from '@smc/shared';
import { useAuth } from '../../context/AuthContext.jsx';
import { timetableService } from '../../services/timetableService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import TimetableFrame from './components/TimetableFrame.jsx';
import TimetableGrid from './components/TimetableGrid.jsx';
import PrintSheet from './components/PrintSheet.jsx';
import styles from './Timetable.module.css';

/**
 * The signed-in user's published timetable(s): a teacher's own lessons, a
 * student's class, or each linked child's class (switch between children).
 */
export default function MyTimetable() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync(() => timetableService.mine());
  const [key, setKey] = useState('');
  const people = data?.people ?? [];
  const person = people.find((p) => p.key === key) ?? people[0];
  const teacher = user?.role === ROLES.TEACHER;

  let body;
  if (loading && !data) body = <LoadingSpinner block label="Loading your timetable…" />;
  else if (error) body = <Notification type="error" title="The timetable could not be loaded">{error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reload}>Try again</Button></Notification>;
  else if (!people.length) body = <EmptyState icon={CalendarDays} title="Nothing to show">{teacher ? 'Your account isn’t linked to a staff record yet. Ask an administrator.' : 'Timetables appear here for the children linked to your account.'}</EmptyState>;
  else if (!data.timetable) body = <EmptyState icon={CalendarDays} title="No timetable published yet">The school hasn’t published this term’s timetable. You’ll get a notification when it does.</EmptyState>;
  else {
    const title = person.kind === 'teacher' ? person.name : `${person.name}${person.subtitle ? ` · ${person.subtitle}` : ''}`;
    body = (
      <>
        {people.length > 1 && (
          <SegmentedControl label="Timetable of" options={people.map((p) => ({ value: p.key, label: p.kind === 'teacher' ? 'My teaching' : p.name.split(' ')[0] }))} value={person.key} onChange={setKey} />
        )}
        <Card
          title={title}
          subtitle={`${data.timetable.term.name}, ${data.timetable.academicYear.name} · ${person.lessons.length} lessons a week`}
          actions={<Button size="sm" variant="ghost" icon={Printer} onClick={() => window.print()}>Print</Button>}
        >
          {person.kind !== 'teacher' && !person.classId ? <p className={styles.muted}>{person.name} isn’t in a class this year.</p> : (
            <PrintSheet school={data.school} timetable={data.timetable} title={person.name} subtitle={person.kind === 'teacher' ? 'Teaching timetable' : person.subtitle}>
              <TimetableGrid periods={data.periods} days={data.days} lessons={person.lessons} mode={person.kind === 'teacher' ? 'teacher' : 'class'} />
            </PrintSheet>
          )}
        </Card>
      </>
    );
  }

  if (teacher) return <TimetableFrame title="My timetable" description="Your published weekly teaching timetable.">{body}</TimetableFrame>;
  return (
    <div className={styles.stack}>
      <PageHeader icon={CalendarDays} title="Timetable" description={user?.role === ROLES.STUDENT ? 'Your class’s weekly lessons.' : 'Weekly lessons of your children’s classes.'} />
      {body}
    </div>
  );
}
