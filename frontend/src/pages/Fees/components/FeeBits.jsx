import { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { ADJUSTMENT_STATUS_TONES, INVOICE_STATUS_LABELS, INVOICE_STATUS_TONES, studentFullName } from '@smc/shared';
import { api } from '../../../services/apiClient.js';
import { imageUrl } from '../../../services/brandingService.js';
import Badge from '../../../components/common/Badge.jsx';
import SchoolLogo from '../../../components/common/SchoolLogo.jsx';
import { cx } from '../../../utils/cx.js';
import { money, useDebounced } from '../useFees.js';
import styles from './FeeBits.module.css';

export function InvoiceStatusBadge({ status, label }) {
  return <Badge tone={INVOICE_STATUS_TONES[status] ?? 'neutral'} dot>{label ?? INVOICE_STATUS_LABELS[status] ?? status}</Badge>;
}

export function AdjustmentStatusBadge({ status, label }) {
  return <Badge tone={ADJUSTMENT_STATUS_TONES[status] ?? 'neutral'} dot>{label}</Badge>;
}

/** One figure per currency (never added together). rows: [{ currency, [field]: cents }]. */
export function PerCurrency({ rows, field, empty = '—' }) {
  if (!rows?.length) return <span>{empty}</span>;
  return (
    <span className={styles.perCurrency}>
      {rows.map((r) => <span key={r.currency}>{money(r[field] ?? 0, r.currency)}</span>)}
    </span>
  );
}

/** An amount field: typed as "150.00", turned into cents by the page (no float maths). */
export function AmountInput({ label, currency, value, onChange, error, hint, required, id, disabled }) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={styles.amount}>
      <label htmlFor={inputId} className={styles.amountLabel}>{label}{required && <span aria-hidden="true"> *</span>}</label>
      <div className={cx(styles.amountBox, error && styles.amountError)}>
        {currency && <span className={styles.currency}>{currency}</span>}
        <input
          id={inputId}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={value}
          disabled={disabled}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || hint ? `${inputId}-note` : undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
        />
      </div>
      {(error || hint) && <span id={`${inputId}-note`} className={error ? styles.errorText : styles.hint}>{error ?? hint}</span>}
    </div>
  );
}

/** Search the school's students by name or admission number (uses /api/students?q=). */
export function StudentPicker({ value, onChange, label = 'Student', autoFocus = false }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounced(q, 250);
  const listId = useId();
  const box = useRef(null);

  useEffect(() => {
    if (debounced.trim().length < 2) { setResults([]); return undefined; }
    let live = true;
    setLoading(true);
    api.students.list({ q: debounced.trim(), pageSize: 8, archived: 'all' })
      .then((r) => live && setResults(r.students))
      .catch(() => live && setResults([]))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [debounced]);

  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (value) {
    return (
      <div className={styles.picked}>
        <span className={styles.pickedLabel}>{label}</span>
        <div className={styles.pickedBox}>
          <span><strong>{value.name}</strong> <span className={styles.muted}>{value.admissionNumber}{value.className ? ` · ${value.className}` : ''}</span></span>
          <button type="button" className={styles.clear} onClick={() => onChange(null)} aria-label="Choose another student"><X size={14} aria-hidden="true" /></button>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.picker} ref={box}>
      <label htmlFor={`${listId}-q`} className={styles.amountLabel}>{label}</label>
      <div className={styles.searchBox}>
        <Search size={15} aria-hidden="true" />
        <input
          id={`${listId}-q`}
          autoFocus={autoFocus}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
          placeholder="Name or admission number"
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        />
      </div>
      {open && q.trim().length >= 2 && (
        <ul id={listId} role="listbox" className={styles.results}>
          {loading && !results.length && <li className={styles.muted}>Searching…</li>}
          {!loading && !results.length && <li className={styles.muted}>No student found.</li>}
          {results.map((s) => (
            <li key={s.id} role="option" aria-selected="false">
              <button type="button" onClick={() => { onChange({ id: s.id, name: studentFullName(s), admissionNumber: s.admissionNumber, className: s.currentClass?.name ?? null }); setQ(''); setOpen(false); }}>
                <strong>{studentFullName(s)}</strong>
                <span className={styles.muted}>{s.admissionNumber}{s.currentClass?.name ? ` · ${s.currentClass.name}` : ''}{s.archivedAt ? ' · archived' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Letterhead of printed fee documents (invoice, receipt, statement): logo, name, motto, contacts, title. */
export function DocumentHead({ branding, school, title, number }) {
  const contacts = [branding.contacts?.address, branding.contacts?.phone, branding.contacts?.email, branding.contacts?.website].filter(Boolean);
  return (
    <>
      <header className={styles.docHead}>
        {branding.logo && <SchoolLogo url={imageUrl(branding.logo)} size={56} />}
        <div className={styles.docHeadText}>
          <h1 className={styles.docSchool}>{branding.schoolName}</h1>
          {branding.motto && <p className={styles.docMotto}>{branding.motto}</p>}
          {contacts.length > 0 && <p className={styles.docContacts}>{contacts.join(' · ')}</p>}
          {school?.registrationNumber && <p className={styles.docContacts}>Reg. no. {school.registrationNumber}</p>}
        </div>
      </header>
      <div className={styles.docBand}><span>{title}</span>{number && <span>{number}</span>}</div>
    </>
  );
}

/** Styles for the printable paper (shared by invoice / receipt / statement views). */
export { styles as docStyles };
