import { useState } from 'react';
import { Award, BarChart3, RotateCcw } from 'lucide-react';
import { resultsService } from '../../services/resultsService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import StudentResultCard from './components/StudentResultCard.jsx';
import styles from './Results.module.css';

/** Parents (their children) and students (themselves): published results only. */
export default function FamilyResults() {
  const { data, error, loading, reload } = useAsync(() => resultsService.mine());
  const [childId, setChildId] = useState('');
  const children = data?.children ?? [];
  const child = children.find((c) => c.student.id === childId) ?? children[0];

  let body;
  if (loading && !data) body = <LoadingSpinner block label="Loading results…" />;
  else if (error) body = <Notification type="error" title="Results could not be loaded">{error.message} <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reload}>Try again</Button></Notification>;
  else if (!children.length) body = <EmptyState icon={BarChart3} title="No students linked">Results appear here for the children linked to your account. Ask the school if a child is missing.</EmptyState>;
  else {
    body = (
      <>
        {children.length > 1 && (
          <SegmentedControl label="Child" options={children.map((c) => ({ value: c.student.id, label: c.student.name }))} value={child.student.id} onChange={setChildId} />
        )}
        {child.exams.length ? (
          child.exams.map((e) => <StudentResultCard key={`${e.id}-${e.className}`} exam={e} />)
        ) : (
          <EmptyState icon={BarChart3} title="No published results yet">The school hasn’t published results for {child.student.isSelf ? 'you' : child.student.name} yet. You’ll get a notification when it does.</EmptyState>
        )}
        <Notification type="info">
          Report cards are under <Button size="sm" variant="ghost" icon={Award} to="/report-cards">Report cards</Button>
        </Notification>
      </>
    );
  }
  return (
    <div className={styles.stack}>
      <PageHeader icon={BarChart3} title="Results" description={data?.isStudent ? 'Your published examination results.' : 'Published examination results of your children.'} />
      {body}
    </div>
  );
}
