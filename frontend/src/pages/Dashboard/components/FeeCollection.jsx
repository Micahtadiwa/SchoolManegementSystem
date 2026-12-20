import { Wallet } from 'lucide-react';
import { formatMoney, formatNumber } from '../../../utils/format.js';
import Panel from './Panel.jsx';
import styles from './sections.module.css';

/**
 * Fee collection for the current term, one block per currency (amounts in
 * different currencies are never added together).
 */
export default function FeeCollection({ data, loading, error, onRetry }) {
  const list = data?.currencies ?? [];
  return (
    <Panel title="Fee collection" subtitle={data?.period ? `Invoices for ${data.period}` : 'This term'} icon={Wallet} moduleKey="fees" loading={loading} error={error} onRetry={onRetry}>
      {data && !list.length && <p className={styles.muted}>No invoices issued for {data.period ?? 'this term'} yet.</p>}
      {list.map((f) => {
        const rate = f.collectedPercent ?? 0;
        return (
          <div key={f.currency} className={styles.fees}>
            <div>
              <span className={styles.bigStat}>{f.collectedPercent == null ? '—' : `${rate.toFixed(1)}%`}</span>
              <span className={styles.bigStatLabel}>of {f.currency} fees collected</span>
            </div>
            <div className={styles.meter} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rate)} aria-label={`${f.currency} fees collected`}>
              <span className={styles.meterFill} style={{ width: `${Math.min(rate, 100)}%` }} />
            </div>
            <dl className={styles.breakdown}>
              <div><dt>Collected</dt><dd>{formatMoney(f.collectedCents, f.currency)}</dd></div>
              <div><dt>Billed</dt><dd>{formatMoney(f.billedCents, f.currency)}</dd></div>
              <div><dt>Outstanding</dt><dd>{formatMoney(f.outstandingCents, f.currency)}</dd></div>
            </dl>
            <p className={styles.muted}>
              {formatNumber(f.accountsWithBalance)} student{f.accountsWithBalance === 1 ? '' : 's'} with a balance
              {f.overdueCents > 0 && <> · {formatMoney(f.overdueCents, f.currency)} overdue</>}
              {f.adjustedCents > 0 && <> · {formatMoney(f.adjustedCents, f.currency)} in discounts and waivers</>}
            </p>
          </div>
        );
      })}
    </Panel>
  );
}
