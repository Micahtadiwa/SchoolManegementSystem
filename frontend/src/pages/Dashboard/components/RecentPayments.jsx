import { Link } from 'react-router';
import { Receipt } from 'lucide-react';
import { formatMoney, formatShortDate } from '../../../utils/format.js';
import DataTable from '../../../components/common/DataTable.jsx';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

export default function RecentPayments({ data, loading, error, onRetry }) {
  const columns = [
    {
      key: 'student',
      header: 'Student',
      primary: true,
      render: (r) => (
        <span>
          <span className={styles.personName}>{r.student}</span>
          <Link to={r.to} className={styles.personMeta}>{r.receiptNo}</Link>
        </span>
      ),
    },
    { key: 'method', header: 'Method' },
    { key: 'paidAt', header: 'Paid', render: (r) => formatShortDate(r.paidAt) },
    { key: 'amountCents', header: 'Amount', align: 'right', render: (r) => <span className={styles.amount}>{formatMoney(r.amountCents, r.currency)}</span> },
  ];

  return (
    <Panel title="Recent payments" subtitle="Latest fee payments received" icon={Receipt} moduleKey="fees" loading={loading} error={error} onRetry={onRetry}>
      <DataTable columns={columns} rows={data?.items} caption="Recent payments" empty="No payments recorded yet." />
    </Panel>
  );
}
