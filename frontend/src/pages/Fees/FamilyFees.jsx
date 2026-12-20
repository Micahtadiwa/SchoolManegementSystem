import { useState } from 'react';
import { Link } from 'react-router';
import { EyeOff, Wallet } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import SegmentedControl from '../../components/common/SegmentedControl.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { InvoiceStatusBadge } from './components/FeeBits.jsx';
import { money } from './useFees.js';
import styles from './Fees.module.css';

/** /fees for parents (and students when the school allows): read-only balances, invoices and receipts per child. */
export default function FamilyFees() {
  const res = useAsync(() => feeService.mine());
  const [picked, setPicked] = useState(null);
  const d = res.data;
  const title = 'My fees';
  const description = 'Balances, invoices and receipts. To pay, use the school\'s usual payment channels; the bursar records each payment and a receipt appears here.';

  if (res.loading && !d) return <FeesFrame title={title} description={description}><LoadingSpinner block label="Loading fees…" /></FeesFrame>;
  if (res.error) return <FeesFrame title={title} description={description}><Notification type="error">{res.error.message}</Notification></FeesFrame>;
  if (!d.people.length) {
    return (
      <FeesFrame title={title} description={description}>
        {d.studentsHidden
          ? <EmptyState icon={EyeOff} title="Fees are shared with your guardians">Your school shows fee balances and receipts to guardians only.</EmptyState>
          : d.guardiansHidden
          ? <EmptyState icon={EyeOff} title="Fees aren't shown here">Your school doesn't show fee balances online. Contact the school office or bursar for your children's fees.</EmptyState>
          : <EmptyState icon={Wallet} title="No children linked">Ask the school to link your children to your guardian record to see their fees here.</EmptyState>}
      </FeesFrame>
    );
  }
  const p = d.people.find((x) => x.id === picked) ?? d.people[0];

  return (
    <FeesFrame title={title} description={description}>
      {d.people.length > 1 && <SegmentedControl label="Child" options={d.people.map((x) => ({ value: x.id, label: x.name }))} value={p.id} onChange={setPicked} />}
      <p className={styles.muted}><strong>{p.name}</strong> · {p.admissionNumber}{p.className ? ` · ${p.className}` : ''}</p>
      <div className={styles.money}>
        {p.balances.length ? p.balances.map((b) => (
          <div key={b.currency} className={styles.moneyCard}>
            <span>Balance ({b.currency})</span>
            <strong className={b.overdueCents ? styles.danger : undefined}>{money(b.balanceCents, b.currency)}</strong>
            <small>{b.overdueCents ? `${money(b.overdueCents, b.currency)} overdue` : b.nextDue ? `Next due ${b.nextDue}` : 'Nothing due'}</small>
          </div>
        )) : <div className={styles.moneyCard}><span>Balance</span><strong className={styles.ok}>Fully paid</strong><small>Nothing owed right now</small></div>}
      </div>
      <div className={`${styles.actions} noPrint`}><Button variant="secondary" to={`/fees/statements/${p.id}`}>Statement of account</Button></div>
      <Card title="Invoices" padded={false}>
        <DataTable
          columns={[
            { key: 'no', header: 'Invoice', primary: true, render: (i) => <span className={styles.cellMain}><Link className={styles.link} to={`/fees/invoices/${i.id}`}>{i.invoiceNumber}</Link><span className={styles.small}>{i.term?.name}{i.academicYear ? `, ${i.academicYear.name}` : ''}</span></span> },
            { key: 'due', header: 'Due', render: (i) => <span className={styles.cellMain}><span>{i.dueDate ?? '—'}</span>{i.daysOverdue > 0 && <span className={`${styles.small} ${styles.danger}`}>{i.daysOverdue} days overdue</span>}</span> },
            { key: 'total', header: 'Total', align: 'right', render: (i) => <span className={styles.num}>{money(i.totalCents, i.currency)}</span> },
            { key: 'bal', header: 'Balance', align: 'right', render: (i) => <span className={`${styles.num} ${styles.strong}`}>{money(i.balanceCents, i.currency)}</span> },
            { key: 'status', header: 'Status', render: (i) => <InvoiceStatusBadge status={i.status} label={i.statusLabel} /> },
          ]}
          rows={p.invoices}
          empty="No invoices yet."
        />
      </Card>
      <Card title="Payments and receipts" padded={false}>
        <DataTable
          columns={[
            { key: 'no', header: 'Receipt', primary: true, render: (r) => <Link className={styles.link} to={`/fees/receipts/${r.id}`}>{r.receiptNumber}</Link> },
            { key: 'date', header: 'Date', render: (r) => r.paidAt },
            { key: 'method', header: 'Method', render: (r) => r.methodLabel },
            { key: 'amount', header: 'Amount', align: 'right', render: (r) => <span className={styles.num}>{r.voided ? <s>{money(r.amountCents, r.currency)}</s> : money(r.amountCents, r.currency)}</span> },
            { key: 'note', header: '', render: (r) => (r.voided ? <span className={styles.small}>Reversed</span> : null) },
          ]}
          rows={p.payments}
          empty="No payments recorded yet."
        />
      </Card>
    </FeesFrame>
  );
}
