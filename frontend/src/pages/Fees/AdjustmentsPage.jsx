import { useState } from 'react';
import { Link } from 'react-router';
import { BadgePercent, Check, Undo2, X } from 'lucide-react';
import { ADJUSTMENT_STATUSES, ADJUSTMENT_STATUS_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { AdjustmentStatusBadge } from './components/FeeBits.jsx';
import { money, useDebounced, useFeeOptions, useUrlFilters } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/adjustments: discounts, scholarships, bursaries, waivers and credits. Bursars request; admins approve, reject and reverse. */
export default function AdjustmentsPage() {
  const [f, setF] = useUrlFilters(['status', 'q']);
  const opts = useFeeOptions('');
  const q = useDebounced(f.q);
  const query = { status: f.status || undefined, q: q || undefined };
  const list = useAsync(() => feeService.adjustments(query), JSON.stringify(query));
  const [acting, setActing] = useState(null);
  const [notice, setNotice] = useState(null);
  const canApprove = opts.data?.access.canApprove;
  const rows = list.data?.adjustments ?? [];

  const act = async (kind, ad, text) => {
    if (kind === 'approve') await feeService.approveAdjustment(ad.id, text || undefined);
    if (kind === 'reject') await feeService.rejectAdjustment(ad.id, text || undefined);
    if (kind === 'reverse') await feeService.reverseAdjustment(ad.id, text);
    setActing(null);
    setNotice({ approve: 'Adjustment approved; the invoice balance went down.', reject: 'Adjustment rejected.', reverse: 'Adjustment reversed; the invoice balance went back up.' }[kind]);
    list.reload();
  };

  return (
    <FeesFrame title="Adjustments" description="Discounts, scholarships, bursaries, fee waivers and credits come off an invoice's balance without changing its lines. Each is recorded with who asked, who approved and why.">
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {opts.data && !canApprove && <Notification type="info">Your requests wait for an administrator's approval. Add an adjustment from the invoice page.</Notification>}
      <div className={styles.filters}>
        <Input className={styles.grow} label="Search" placeholder="Student, admission or invoice number" value={f.q} onChange={(e) => setF({ q: e.target.value })} />
        <Select label="Status" value={f.status} placeholder="Any status" options={ADJUSTMENT_STATUSES.map((s) => ({ value: s, label: ADJUSTMENT_STATUS_LABELS[s] }))} onChange={(e) => setF({ status: e.target.value })} />
      </div>
      {list.loading && !list.data ? <LoadingSpinner block label="Loading adjustments…" /> : list.error ? <Notification type="error">{list.error.message}</Notification> : !rows.length ? (
        <EmptyState icon={BadgePercent} title="No adjustments">Open an invoice and choose "Discount, bursary or waiver" to add one.</EmptyState>
      ) : (
        <Card padded={false} title={`${rows.length} adjustment${rows.length === 1 ? '' : 's'}`}>
          <DataTable
            columns={[
              { key: 'student', header: 'Student', primary: true, render: (a) => <span className={styles.cellMain}><span>{a.student.name}</span><Link className={styles.small} to={`/fees/invoices/${a.invoice.id}`}>{a.invoice.invoiceNumber}{a.invoiceItem ? ` · ${a.invoiceItem.description}` : ''}</Link></span> },
              { key: 'kind', header: 'Kind', render: (a) => <span className={styles.cellMain}><span>{a.kindLabel}</span><span className={styles.small}>{a.reason}</span></span> },
              { key: 'amount', header: 'Amount', align: 'right', render: (a) => <span className={styles.num}>{money(a.amountCents, a.currency)}</span> },
              { key: 'who', header: 'Requested / decided', render: (a) => <span className={styles.cellMain}><span>{a.requestedBy ?? '—'} <span className={styles.small}>{new Date(a.requestedAt).toLocaleDateString()}</span></span>{a.decidedBy && <span className={styles.small}>{a.statusLabel} by {a.decidedBy}{a.decisionNote ? `: ${a.decisionNote}` : ''}</span>}{a.reversedBy && <span className={styles.small}>Reversed by {a.reversedBy}: {a.reverseReason}</span>}</span> },
              { key: 'status', header: 'Status', render: (a) => <AdjustmentStatusBadge status={a.status} label={a.statusLabel} /> },
              {
                key: 'act', header: '', render: (a) => canApprove && (
                  <span className={styles.actions}>
                    {a.status === 'pending' && <Button size="sm" variant="ghost" icon={Check} onClick={() => setActing({ kind: 'approve', ad: a })}>Approve</Button>}
                    {a.status === 'pending' && <Button size="sm" variant="ghost" icon={X} onClick={() => setActing({ kind: 'reject', ad: a })}>Reject</Button>}
                    {a.status === 'approved' && <Button size="sm" variant="ghost" icon={Undo2} onClick={() => setActing({ kind: 'reverse', ad: a })}>Reverse</Button>}
                  </span>
                ),
              },
            ]}
            rows={rows}
          />
        </Card>
      )}
      <ReasonModal open={Boolean(acting)} onClose={() => setActing(null)}
        title={acting ? `${{ approve: 'Approve', reject: 'Reject', reverse: 'Reverse' }[acting.kind]} ${acting.ad.kindLabel.toLowerCase()} of ${money(acting.ad.amountCents, acting.ad.currency)}?` : ''}
        description={acting?.kind === 'approve' ? `For ${acting.ad.student.name} on ${acting.ad.invoice.invoiceNumber}: ${acting.ad.reason}` : acting?.kind === 'reverse' ? 'The amount goes back onto the invoice balance. The adjustment stays on record, marked reversed.' : undefined}
        confirmLabel={acting ? { approve: 'Approve', reject: 'Reject', reverse: 'Reverse' }[acting.kind] : 'Confirm'}
        variant={acting?.kind === 'approve' ? 'primary' : 'danger'}
        requireReason={acting?.kind === 'reverse'}
        reasonLabel={acting?.kind === 'reverse' ? 'Reason' : 'Note (optional)'}
        onConfirm={(text) => act(acting.kind, acting.ad, text)} />
    </FeesFrame>
  );
}
