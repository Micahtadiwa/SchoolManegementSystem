import { useNavigate } from 'react-router';
import { ScrollText } from 'lucide-react';
import Card from '../../components/common/Card.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { StudentPicker } from './components/FeeBits.jsx';
import styles from './Fees.module.css';

/** /fees/statements: choose a student to open their statement of account. */
export default function StatementsPage() {
  const navigate = useNavigate();
  return (
    <FeesFrame title="Student statements" description="Every invoice, payment, adjustment and reversal for one student, with a running balance per currency.">
      <Card>
        <div className={styles.stack}>
          <StudentPicker label="Student" value={null} onChange={(s) => s && navigate(`/fees/statements/${s.id}`)} autoFocus />
          <EmptyState compact icon={ScrollText} title="Choose a student">Search by name or admission number. Statements can be filtered by year, term, currency and dates, and printed or saved as PDF.</EmptyState>
        </div>
      </Card>
    </FeesFrame>
  );
}
