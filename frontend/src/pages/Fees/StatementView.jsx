import { Link, useParams } from 'react-router';
import { Printer } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from '../../components/common/Button.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { DocumentHead, docStyles as d } from './components/FeeBits.jsx';
import { money, termOptions, useUrlFilters, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

const STAFF = new Set(['admin', 'bursar']);

/** /fees/statements/:id: statement of account per currency (staff, and the student's own family). */
export default function StatementView() {
  const { id } = useParams();
  const { user } = useAuth();
  const staff = STAFF.has(user?.role);
  const [f, setF] = useUrlFilters(['year', 'term', 'currency', 'from', 'to']);
  const query = { academicYearId: f.year || undefined, termId: f.term || undefined, currency: f.currency || undefined, from: f.from || undefined, to: f.to || undefined };
  const res = useAsync(() => feeService.statement(id, query), `${id}|${JSON.stringify(query)}`);
  // Years for the filter: staff use the fee options; families pick from what the statement shows.
  const opts = useAsync(() => (staff ? feeService.options() : Promise.resolve(null)), staff ? 'staff' : 'family');
  const s = res.data;

  if (res.loading && !s) return <FeesFrame title="Statement"><LoadingSpinner block label="Loading statement…" /></FeesFrame>;
  if (res.error) return <FeesFrame title="Statement"><Notification type="error">{res.error.message}</Notification></FeesFrame>;
  const b = s.branding;
  const years = opts.data?.years ?? [];
  const year = years.find((y) => y.id === f.year);
  const period = [f.from && `from ${f.from}`, f.to && `to ${f.to}`].filter(Boolean).join(' ');

  return (
    <FeesFrame title={`Statement: ${s.student.name}`} description={`${s.student.admissionNumber}${s.student.class ? ` · ${s.student.class}` : ''}`}
      actions={<><Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print / PDF</Button>{!staff && <Button variant="ghost" to="/fees">Back</Button>}</>}>
      <div className={styles.filters}>
        {staff && <Select label="Academic year" value={f.year} placeholder="All years" options={yearOptions(years)} onChange={(e) => setF({ year: e.target.value, term: '' })} />}
        {staff && year && <Select label="Term" value={f.term} placeholder="All terms" options={termOptions(year)} onChange={(e) => setF({ term: e.target.value })} />}
        <Select label="Currency" value={f.currency} placeholder="All currencies" options={[...new Set([...(opts.data?.currencies ?? []), ...s.accounts.map((a) => a.currency)])].map((c) => ({ value: c, label: c }))} onChange={(e) => setF({ currency: e.target.value })} />
        <Input label="From" type="date" value={f.from} onChange={(e) => setF({ from: e.target.value })} />
        <Input label="To" type="date" value={f.to} onChange={(e) => setF({ to: e.target.value })} />
      </div>

      <article className={d.paper} style={{ '--doc-primary': b.colors.primary, '--doc-on-primary': b.colors.onPrimary }}>
        <DocumentHead branding={b} school={s.school} title="Statement of account" number={new Date(s.generatedAt).toLocaleDateString()} />
        <dl className={d.facts}>
          <div><dt>Student</dt><dd>{s.student.name}</dd></div>
          <div><dt>Admission no.</dt><dd>{s.student.admissionNumber}</dd></div>
          <div><dt>Class</dt><dd>{s.student.class ?? '—'}{s.student.academicYear ? ` (${s.student.academicYear})` : ''}</dd></div>
          {(period || year || f.currency) && <div><dt>Showing</dt><dd>{[year?.name, year?.terms.find((t) => t.id === f.term)?.name, f.currency, period].filter(Boolean).join(' · ')}</dd></div>}
        </dl>
        {!s.accounts.length && <p className={d.note}>No issued invoices in this selection.</p>}
        {s.accounts.map((acc) => (
          <section key={acc.currency} className={styles.tight}>
            <div className={d.summary}>
              <div><span>{acc.currency} charged</span><strong>{money(acc.chargesCents, acc.currency)}</strong></div>
              <div><span>{acc.currency} paid</span><strong>{money(acc.paymentsCents - acc.reversalsCents, acc.currency)}</strong></div>
              <div><span>{acc.currency} balance</span><strong>{money(acc.closingCents, acc.currency)}</strong></div>
            </div>
            <table className={d.lines}>
              <thead><tr><th>Date</th><th>Details</th><th className={d.num}>Charges</th><th className={d.num}>Credits</th><th className={d.num}>Balance</th></tr></thead>
              <tbody>
                {(f.from || acc.openingCents !== 0) && <tr><td>{f.from ?? ''}</td><td>Opening balance</td><td /><td /><td className={d.num}>{money(acc.openingCents, acc.currency)}</td></tr>}
                {acc.entries.map((e, i) => (
                  <tr key={i}>
                    <td>{e.date}</td>
                    <td>
                      {e.type === 'payment' && e.paymentId ? <Link className={styles.link} to={`/fees/receipts/${e.paymentId}`}>{e.label}</Link> : e.invoiceId && e.type === 'invoice' ? <Link className={styles.link} to={`/fees/invoices/${e.invoiceId}`}>{e.label}</Link> : e.label}
                      {e.type === 'payment' && e.reference && <span className={d.sub}>Ref. {e.reference}</span>}
                    </td>
                    <td className={d.num}>{e.chargeCents ? money(e.chargeCents, acc.currency) : ''}</td>
                    <td className={d.num}>{e.creditCents ? money(e.creditCents, acc.currency) : ''}</td>
                    <td className={d.num}>{money(e.balanceCents, acc.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className={d.strong}><td colSpan={4}>Closing balance ({acc.currency})</td><td className={d.num}>{money(acc.closingCents, acc.currency)}</td></tr></tfoot>
            </table>
          </section>
        ))}
        <footer className={d.foot}><span>{b.footerText ?? ''}</span><span>Generated {new Date(s.generatedAt).toLocaleString()}</span></footer>
      </article>
    </FeesFrame>
  );
}
