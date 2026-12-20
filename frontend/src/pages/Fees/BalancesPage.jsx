import { useState } from 'react';
import { Link } from 'react-router';
import { BellRing, CheckCircle2, Download, Printer } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { PerCurrency } from './components/FeeBits.jsx';
import { exportRows, money, plainAmount, termOptions, useDebounced, useFeeOptions, useUrlFilters, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

const STATES = [{ value: 'unpaid', label: 'No payments yet' }, { value: 'partial', label: 'Partly paid' }, { value: 'overdue', label: 'Overdue' }];
const STATE_BADGE = { overdue: ['error', 'Overdue'], partial: ['primary', 'Partly paid'], unpaid: ['neutral', 'Unpaid'] };

/** /fees/balances: who owes what, per student and currency. */
export default function BalancesPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'level', 'currency', 'state', 'days', 'q', 'page']);
  const opts = useFeeOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const q = useDebounced(f.q);
  const page = Number(f.page) || 1;
  const query = { academicYearId: year?.id, termId: f.term || undefined, classId: f.class || undefined, levelId: f.level || undefined, currency: f.currency || undefined, state: f.state || undefined, minDaysOverdue: f.days || undefined, q: q || undefined, page, pageSize: 100 };
  const list = useAsync(() => (o ? feeService.balances(query) : Promise.resolve(null)), o ? JSON.stringify(query) : 'wait');
  const [reminding, setReminding] = useState(false);
  const d = list.data;

  const exportCsv = () => exportRows('outstanding-balances.csv',
    ['Student', 'Admission no.', 'Class', 'Currency', 'Invoices', 'Invoiced', 'Paid', 'Adjustments', 'Balance', 'Overdue', 'Oldest due date', 'Days overdue'],
    d.rows.map((r) => [r.student.name, r.student.admissionNumber, r.className ?? '', r.currency, r.invoices, plainAmount(r.totalCents), plainAmount(r.paidCents), plainAmount(r.adjustedCents), plainAmount(r.balanceCents), plainAmount(r.overdueCents), r.oldestDue ?? '', r.maxDaysOverdue]));

  return (
    <FeesFrame title="Outstanding balances" description="Students with unpaid fees, one row per currency. Amounts in different currencies are never added together."
      actions={<Button variant="secondary" icon={BellRing} onClick={() => setReminding(true)}>Send reminders</Button>}>
      {o && (
        <div className={styles.filters}>
          <Input className={styles.grow} label="Search" placeholder="Student or admission number" value={f.q} onChange={(e) => setF({ q: e.target.value, page: '' })} />
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '', page: '' })} />
          <Select label="Term" value={f.term} placeholder="All terms" options={termOptions(year)} onChange={(e) => setF({ term: e.target.value, page: '' })} />
          <Select label="Grade" value={f.level} placeholder="All grades" options={o.levels.map((l) => ({ value: String(l.id), label: l.name }))} onChange={(e) => setF({ level: e.target.value, class: '', page: '' })} />
          <Select label="Class" value={f.class} placeholder="All classes" options={o.classes.filter((c) => !f.level || String(c.levelId) === f.level).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => setF({ class: e.target.value, page: '' })} />
          <Select label="Payment status" value={f.state} placeholder="Everyone who owes" options={STATES} onChange={(e) => setF({ state: e.target.value, page: '' })} />
          <Input label="At least … days overdue" type="number" min={1} max={3650} value={f.days} onChange={(e) => setF({ days: e.target.value, page: '' })} />
          {o.currencies.length > 1 && <Select label="Currency" value={f.currency} placeholder="All currencies" options={o.currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => setF({ currency: e.target.value, page: '' })} />}
        </div>
      )}
      {!d ? (list.error || opts.error ? <Notification type="error">{(list.error ?? opts.error).message}</Notification> : <LoadingSpinner block label="Loading balances…" />) : !d.rows.length ? (
        <EmptyState icon={CheckCircle2} tone="success" title="Nothing outstanding">No student owes fees in these filters.</EmptyState>
      ) : (
        <>
          <div className={styles.money}>
            <div className={styles.moneyCard}><span>Outstanding</span><strong><PerCurrency rows={d.totals} field="balanceCents" /></strong></div>
            <div className={styles.moneyCard}><span>Of which overdue</span><strong className={styles.danger}><PerCurrency rows={d.totals} field="overdueCents" /></strong></div>
            <div className={styles.moneyCard}><span>Students</span><strong>{d.totals.map((t) => <span key={t.currency} className={styles.cellMain}>{t.students}{d.totals.length > 1 ? ` (${t.currency})` : ''}</span>)}</strong></div>
          </div>
          <Card padded={false} title={`${d.total} balance${d.total === 1 ? '' : 's'}`} actions={<span className={`${styles.actions} noPrint`}><Button size="sm" variant="ghost" icon={Download} onClick={exportCsv}>CSV</Button><Button size="sm" variant="ghost" icon={Printer} onClick={() => window.print()}>Print</Button></span>}>
            <DataTable
              columns={[
                { key: 'student', header: 'Student', primary: true, render: (r) => <span className={styles.cellMain}><Link className={styles.link} to={`/fees/statements/${r.student.id}`}>{r.student.name}</Link><span className={styles.small}>{r.student.admissionNumber} · {r.className ?? '—'}</span></span> },
                { key: 'inv', header: 'Invoices', render: (r) => r.invoices },
                { key: 'paid', header: 'Paid', align: 'right', render: (r) => <span className={styles.num}>{money(r.paidCents, r.currency)}</span> },
                { key: 'bal', header: 'Balance', align: 'right', render: (r) => <span className={`${styles.num} ${styles.strong}`}>{money(r.balanceCents, r.currency)}</span> },
                { key: 'due', header: 'Oldest due', render: (r) => <span className={styles.cellMain}><span>{r.oldestDue ?? '—'}</span>{r.maxDaysOverdue > 0 && <span className={`${styles.small} ${styles.danger}`}>{r.maxDaysOverdue} days overdue</span>}</span> },
                { key: 'state', header: 'Status', render: (r) => <Badge tone={STATE_BADGE[r.state][0]} dot>{STATE_BADGE[r.state][1]}</Badge> },
                { key: 'act', header: '', render: (r) => <Button size="sm" variant="ghost" to={`/fees/payments/new?student=${r.student.id}`}>Record payment</Button> },
              ]}
              rows={d.rows.map((r) => ({ ...r, id: r.key }))}
            />
            {d.total > d.pageSize && (
              <div className={styles.pager}>
                <span className={styles.muted}>Page {page} of {Math.ceil(d.total / d.pageSize)}</span>
                <span className={styles.actions}>
                  <Button size="sm" disabled={page <= 1} onClick={() => setF({ page: String(page - 1) })}>Previous</Button>
                  <Button size="sm" disabled={page * d.pageSize >= d.total} onClick={() => setF({ page: String(page + 1) })}>Next</Button>
                </span>
              </div>
            )}
          </Card>
        </>
      )}
      {reminding && <RemindersModal onClose={() => setReminding(false)} />}
    </FeesFrame>
  );
}

/** Preview, then send in-app reminders to the guardians of students with invoices due soon or overdue. Never twice for the same invoice and stage. */
export function RemindersModal({ onClose }) {
  const preview = useAsync(() => feeService.reminders({ dryRun: true }));
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const p = preview.data;
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await feeService.reminders({ dryRun: false }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const due = p ? p.dueSoon + p.overdue : 0;
  return (
    <Modal open onClose={onClose} title="Payment reminders" description="In-app notifications to guardians (and students, if your school shows them fees) who have an active account."
      footer={result ? <Button variant="primary" onClick={onClose}>Done</Button> : <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!due} onClick={send}>Send {due || ''}</Button></>}>
      <div className={styles.stack}>
        {error && <Notification type="error">{error}</Notification>}
        {preview.loading ? <LoadingSpinner block label="Checking invoices…" /> : preview.error ? <Notification type="error">{preview.error.message}</Notification> : result ? (
          <Notification type="success">{result.notified} notification{result.notified === 1 ? '' : 's'} sent for {result.dueSoon + result.overdue} invoice{result.dueSoon + result.overdue === 1 ? '' : 's'}.</Notification>
        ) : (
          <>
            <ul className={styles.inlineList}>
              <li>{p.dueSoon} invoice{p.dueSoon === 1 ? '' : 's'} due within {p.settings.dueSoonDays} days</li>
              <li>{p.overdue} overdue invoice{p.overdue === 1 ? '' : 's'} (reminded again every {p.settings.overdueRepeatDays} days)</li>
              {p.alreadySent > 0 && <li>{p.alreadySent} already reminded for this stage: skipped</li>}
            </ul>
            {!due && <p className={styles.muted}>Nothing to send right now.</p>}
            {!p.settings.remindersEnabled && <Notification type="info">Reminders are switched off in fee settings.</Notification>}
            <p className={styles.small}>Timing and automatic hourly reminders are set by an administrator under Fees → Settings.</p>
          </>
        )}
      </div>
    </Modal>
  );
}
