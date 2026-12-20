import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { HandCoins, Printer, Undo2 } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { DocumentHead, docStyles as d } from './components/FeeBits.jsx';
import { money } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/receipts/:id: print-ready receipt. Admins can reverse a payment (with a reason); it is never edited or deleted. */
export default function ReceiptView() {
  const { id } = useParams();
  const location = useLocation();
  const res = useAsync(() => feeService.payment(id), id);
  const [reversing, setReversing] = useState(false);
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  if (res.loading && !res.data) return <FeesFrame title="Receipt"><LoadingSpinner block label="Loading receipt…" /></FeesFrame>;
  if (res.error) return <FeesFrame title="Receipt"><Notification type="error">{res.error.message}</Notification></FeesFrame>;
  const { receipt: r, studentBalances, branding: b, school, access: a } = res.data;

  return (
    <FeesFrame title={`Receipt ${r.receiptNumber}`} description={`${r.student.name} · ${r.paidAt}`}
      actions={<>
        <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>
        {a.isStaff && <Button variant="ghost" icon={HandCoins} to="/fees/payments/new">Record another</Button>}
        {a.canApprove && !r.voided && <Button variant="danger" icon={Undo2} onClick={() => setReversing(true)}>Reverse payment</Button>}
      </>}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {r.voided && <Notification type="warning" title="This payment was reversed">{r.voidReason}{r.voidedBy ? ` (by ${r.voidedBy}` : ''}{r.voidedAt ? `, ${new Date(r.voidedAt).toLocaleString()})` : r.voidedBy ? ')' : ''}. It no longer counts towards any invoice.</Notification>}

      <article className={d.paper} style={{ '--doc-primary': b.colors.primary, '--doc-on-primary': b.colors.onPrimary }}>
        <DocumentHead branding={b} school={school} title="Official receipt" number={r.receiptNumber} />
        {r.voided && <span className={d.stamp}>Reversed</span>}
        <dl className={d.facts}>
          <div><dt>Received from / for</dt><dd>{r.student.name}</dd></div>
          <div><dt>Admission no.</dt><dd>{r.student.admissionNumber}</dd></div>
          <div><dt>Class</dt><dd>{r.studentClass ?? '—'}</dd></div>
          <div><dt>Date paid</dt><dd>{r.paidAt}</dd></div>
          <div><dt>Method</dt><dd>{r.methodLabel}</dd></div>
          <div><dt>Reference</dt><dd>{r.reference ?? '—'}</dd></div>
        </dl>
        <div className={d.summary}>
          <div><span>Amount received</span><strong>{money(r.amountCents, r.currency)}</strong></div>
          <div><span>Currency</span><strong>{r.currency}</strong></div>
          <div><span>Still owed ({r.currency})</span><strong>{money(studentBalances.find((x) => x.currency === r.currency)?.balanceCents ?? 0, r.currency)}</strong></div>
        </div>
        <table className={d.lines}>
          <thead><tr><th>Invoice</th><th>Term</th><th className={d.num}>Paid on it</th><th className={d.num}>Balance left</th></tr></thead>
          <tbody>
            {r.allocations.map((al) => (
              <tr key={al.invoiceId}>
                <td>{a.isStaff || !r.voided ? <Link className={styles.link} to={`/fees/invoices/${al.invoiceId}`}>{al.invoiceNumber}</Link> : al.invoiceNumber}</td>
                <td>{al.term ?? '—'}</td>
                <td className={d.num}>{money(al.amountCents, r.currency)}</td>
                <td className={d.num}>{al.invoiceBalanceCents == null ? '—' : money(al.invoiceBalanceCents, r.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {studentBalances.filter((x) => x.currency !== r.currency && x.balanceCents > 0).length > 0 && (
          <p className={d.note}>Also owed in other currencies: {studentBalances.filter((x) => x.currency !== r.currency && x.balanceCents > 0).map((x) => money(x.balanceCents, x.currency)).join(', ')}.</p>
        )}
        {r.note && <p className={d.note}>{r.note}</p>}
        <div className={d.sign}>Received by {r.receivedBy ?? '—'}</div>
        <footer className={d.foot}><span>{b.footerText ?? ''}</span><span>Recorded {new Date(r.recordedAt).toLocaleString()}</span></footer>
      </article>

      <ReasonModal open={reversing} onClose={() => setReversing(false)} title={`Reverse ${r.receiptNumber}?`} confirmLabel="Reverse payment"
        description={`The ${money(r.amountCents, r.currency)} comes off the invoices it paid, and the receipt stays on record marked reversed. Use this for a payment recorded by mistake or a bounced transfer.`}
        onConfirm={async (reason) => { await feeService.reversePayment(r.id, reason); setReversing(false); setNotice('Payment reversed.'); res.reload(); }} />
    </FeesFrame>
  );
}
