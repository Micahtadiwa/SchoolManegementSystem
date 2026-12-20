import { ChartColumn, Download, Printer } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import Tabs from '../../components/common/Tabs.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { exportRows, money, plainAmount, termOptions, useFeeOptions, useUrlFilters, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

const VIEWS = [
  { value: 'byClass', label: 'By class', head: 'Class', full: true },
  { value: 'byGrade', label: 'By grade', head: 'Grade', full: true },
  { value: 'byTerm', label: 'By term', head: 'Term', full: true },
  { value: 'byMethod', label: 'By payment method', head: 'Method', full: false },
  { value: 'byDate', label: 'By date', head: 'Date paid', full: false },
];

/** /fees/reports (and /finance): collections and balances from real records, per currency, with CSV and print. */
export default function ReportsPage() {
  const [f, setF] = useUrlFilters(['year', 'term', 'class', 'currency', 'from', 'to', 'view']);
  const opts = useFeeOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const view = VIEWS.find((v) => v.value === f.view) ?? VIEWS[0];
  const query = { academicYearId: year?.id, termId: f.term || undefined, classId: f.class || undefined, currency: f.currency || undefined, from: f.from || undefined, to: f.to || undefined };
  const rep = useAsync(() => (o ? feeService.reports(query) : Promise.resolve(null)), o ? JSON.stringify(query) : 'wait');
  const r = rep.data;
  const rows = r?.[view.value] ?? [];
  const currencies = [...new Set(rows.map((x) => x.currency))];

  const exportCsv = () => exportRows(`fees-${view.value}-${r.year?.name ?? ''}.csv`,
    [view.head, 'Currency', ...(view.full ? ['Invoiced', 'Collected', 'Outstanding', 'Overdue'] : ['Collected'])],
    rows.map((x) => [x.label, x.currency, ...(view.full ? [plainAmount(x.invoicedCents), plainAmount(x.collectedCents), plainAmount(x.outstandingCents), plainAmount(x.overdueCents)] : [plainAmount(x.collectedCents)])]));
  const filterText = [r?.year?.name, year?.terms.find((t) => t.id === f.term)?.name, o?.classes.find((c) => c.id === f.class)?.name, f.currency, f.from && `paid from ${f.from}`, f.to && `to ${f.to}`].filter(Boolean).join(' · ');

  return (
    <FeesFrame title="Financial reports" description="Fee collection and balances worked out from invoices and payments. Each currency is reported on its own.">
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '', class: '' })} />
          <Select label="Term" value={f.term} placeholder="All terms" options={termOptions(year)} onChange={(e) => setF({ term: e.target.value })} />
          <Select label="Class" value={f.class} placeholder="All classes" options={o.classes.map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => setF({ class: e.target.value })} />
          {o.currencies.length > 1 && <Select label="Currency" value={f.currency} placeholder="All currencies" options={o.currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => setF({ currency: e.target.value })} />}
          <Input label="Paid from" type="date" value={f.from} onChange={(e) => setF({ from: e.target.value })} />
          <Input label="Paid to" type="date" value={f.to} onChange={(e) => setF({ to: e.target.value })} />
        </div>
      )}
      {!r ? (rep.error || opts.error ? <Notification type="error">{(rep.error ?? opts.error).message}</Notification> : <LoadingSpinner block label="Working out the report…" />) : !r.summary.length ? (
        <EmptyState icon={ChartColumn} title="Nothing to report yet">No issued invoices or payments in these filters.</EmptyState>
      ) : (
        <>
          <p className={styles.muted}>{filterText}</p>
          {r.summary.map((s) => (
            <section key={s.currency} className={styles.tight} aria-label={`Summary in ${s.currency}`}>
              {r.summary.length > 1 && <h2 className={styles.currencyHead}>{s.currency}</h2>}
              <div className={styles.money}>
                <div className={styles.moneyCard}><span>Invoiced</span><strong>{money(s.invoicedCents, s.currency)}</strong><small>{s.invoices} invoice{s.invoices === 1 ? '' : 's'}</small></div>
                <div className={styles.moneyCard}><span>Collected</span><strong className={styles.ok}>{money(s.collectedCents, s.currency)}</strong>{s.invoicedCents > 0 && !f.from && !f.to && <small>{Math.round((s.collectedCents / s.invoicedCents) * 100)}% of invoiced</small>}</div>
                <div className={styles.moneyCard}><span>Discounts &amp; waivers</span><strong>{money(s.adjustedCents, s.currency)}</strong></div>
                <div className={styles.moneyCard}><span>Outstanding</span><strong>{money(s.outstandingCents, s.currency)}</strong><small>{money(s.overdueCents, s.currency)} overdue</small></div>
              </div>
            </section>
          ))}
          <Tabs className="noPrint" label="Report" tabs={VIEWS.map((v) => ({ key: v.value, label: v.label }))} value={view.value} onChange={(v) => setF({ view: v })} idPrefix="fee-report" />
          <Card padded={false} title={view.label}
            actions={<span className={`${styles.actions} noPrint`}><Button size="sm" variant="ghost" icon={Download} onClick={exportCsv} disabled={!rows.length}>CSV</Button><Button size="sm" variant="ghost" icon={Printer} onClick={() => window.print()}>Print / PDF</Button></span>}>
            {currencies.length ? currencies.map((cur) => {
              const part = rows.filter((x) => x.currency === cur);
              const max = Math.max(1, ...part.map((x) => x.collectedCents));
              return (
                <div key={cur} className={styles.tight}>
                  {currencies.length > 1 && <h3 className={`${styles.currencyHead} ${styles.pad}`}>{cur}</h3>}
                  <DataTable
                    caption={`${view.label}, ${cur}`}
                    columns={[
                      { key: 'label', header: view.head, primary: true, render: (x) => x.label },
                      ...(view.full ? [{ key: 'inv', header: 'Invoiced', align: 'right', render: (x) => <span className={styles.num}>{money(x.invoicedCents, cur)}</span> }] : []),
                      { key: 'col', header: 'Collected', align: 'right', render: (x) => <span className={styles.num}>{money(x.collectedCents, cur)}</span> },
                      { key: 'bar', header: <span className="sr-only">Share of the largest</span>, render: (x) => <span className={styles.track} aria-hidden="true"><span className={styles.fill} style={{ width: `${(x.collectedCents / max) * 100}%` }} /></span> },
                      ...(view.full ? [
                        { key: 'out', header: 'Outstanding', align: 'right', render: (x) => <span className={styles.num}>{money(x.outstandingCents, cur)}</span> },
                        { key: 'over', header: 'Overdue', align: 'right', render: (x) => <span className={`${styles.num} ${x.overdueCents ? styles.danger : ''}`}>{money(x.overdueCents, cur)}</span> },
                      ] : []),
                    ]}
                    rows={part.map((x) => ({ ...x, id: `${x.key}|${x.currency}` }))}
                  />
                </div>
              );
            }) : <p className={`${styles.muted} ${styles.pad}`}>Nothing in this view for these filters.</p>}
          </Card>
        </>
      )}
    </FeesFrame>
  );
}
