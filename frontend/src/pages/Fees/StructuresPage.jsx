import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Copy, Layers, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import { fieldErrorsFrom } from '../../utils/errors.js';
import FeesFrame from './components/FeesFrame.jsx';
import { money, termOptions, useFeeOptions, useUrlFilters, yearOptions } from './useFees.js';
import styles from './Fees.module.css';

/** /fees/structures: what each grade or class pays per term. */
export default function StructuresPage() {
  const [f, setF] = useUrlFilters(['year', 'term']);
  const opts = useFeeOptions(f.year);
  const o = opts.data;
  const year = o?.years.find((y) => y.id === (f.year || o.yearId));
  const list = useAsync(() => (year ? feeService.structures(f.term ? { termId: f.term } : { academicYearId: year.id }) : Promise.resolve([])), `${year?.id}|${f.term}`);
  const [copying, setCopying] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const location = useLocation();
  const [notice, setNotice] = useState(location.state?.saved ? `${location.state.saved} saved.` : null);
  const canConfigure = o?.access.canConfigure;
  const rows = list.data ?? [];

  return (
    <FeesFrame title="Fee structures" description="The fees each grade or class pays for a term. Once invoices are made from a structure its amounts are locked, so invoices always match." actions={canConfigure && <Button variant="primary" icon={Plus} to="/fees/structures/new">New fee structure</Button>}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {o && (
        <div className={styles.filters}>
          <Select label="Academic year" value={year?.id ?? ''} options={yearOptions(o.years)} onChange={(e) => setF({ year: e.target.value, term: '' })} />
          <Select label="Term" value={f.term} placeholder="All terms" options={termOptions(year)} onChange={(e) => setF({ term: e.target.value })} />
        </div>
      )}
      {(opts.loading && !o) || (list.loading && !list.data) ? <LoadingSpinner block label="Loading fee structures…" /> : opts.error || list.error ? <Notification type="error">{(opts.error ?? list.error).message}</Notification> : !year ? (
        <EmptyState icon={Layers} title="No academic year yet">Create a year with terms under Classes &amp; Subjects first.</EmptyState>
      ) : !rows.length ? (
        <EmptyState icon={Layers} title="No fee structures for this year" actions={canConfigure && <Button variant="primary" icon={Plus} to="/fees/structures/new">New fee structure</Button>}>
          {o.feeItems.length ? 'Set the fees for each grade or class and term.' : 'Add your fee items first, then build a structure from them.'}
        </EmptyState>
      ) : (
        <Card padded={false} title={`${rows.length} fee structure${rows.length === 1 ? '' : 's'}`}>
          <DataTable
            columns={[
              { key: 'name', header: 'Structure', primary: true, render: (s) => <span className={styles.cellMain}><Link className={styles.link} to={`/fees/structures/${s.id}`}>{s.name}</Link><span className={styles.small}>{s.items.length} fee{s.items.length === 1 ? '' : 's'}{s.items.some((i) => i.isOptional) ? ' · some optional' : ''}</span></span> },
              { key: 'term', header: 'Term', render: (s) => s.term.name },
              { key: 'for', header: 'Applies to', render: (s) => s.appliesTo },
              { key: 'due', header: 'Due', render: (s) => s.dueDate ?? '—' },
              { key: 'total', header: 'Compulsory total', align: 'right', render: (s) => <span className={styles.cellMain}><span className={styles.num}>{money(s.totalCents, s.currency)}</span>{s.optionalCents > 0 && <span className={styles.small}>+ {money(s.optionalCents, s.currency)} optional</span>}</span> },
              { key: 'inv', header: 'Invoices', render: (s) => (s.locked ? <Badge tone="primary"><Lock size={12} aria-hidden="true" /> {s.invoices} invoiced</Badge> : <Badge tone={s.isActive ? 'success' : 'neutral'} dot>{s.isActive ? 'Not invoiced' : 'Inactive'}</Badge>) },
              {
                key: 'act', header: '', render: (s) => (
                  <span className={styles.actions}>
                    <Button size="sm" variant="ghost" to={`/fees/invoices/generate?structure=${s.id}`}>Invoice</Button>
                    {canConfigure && <Button size="sm" variant="ghost" icon={Pencil} to={`/fees/structures/${s.id}`} aria-label={`Edit ${s.name}`} />}
                    {canConfigure && <Button size="sm" variant="ghost" icon={Copy} onClick={() => setCopying(s)} aria-label={`Copy ${s.name}`} />}
                    {canConfigure && !s.invoices && !s.cancelledInvoices && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDeleting(s)} aria-label={`Delete ${s.name}`} />}
                  </span>
                ),
              },
            ]}
            rows={rows}
          />
        </Card>
      )}
      {copying && <CopyModal structure={copying} years={o.years} classes={o.classes} onClose={() => setCopying(null)} onDone={(s) => { setCopying(null); setNotice(`Copied to ${s.term.name}, ${s.academicYear.name} as "${s.name}".`); list.reload(); }} />}
      <ConfirmationModal open={Boolean(deleting)} onClose={() => setDeleting(null)} title={`Delete ${deleting?.name}?`} confirmLabel="Delete" onConfirm={async () => { await feeService.deleteStructure(deleting.id); setDeleting(null); setNotice('Fee structure deleted.'); list.reload(); }}>
        No invoices were made from it. This can't be undone.
      </ConfirmationModal>
    </FeesFrame>
  );
}

function CopyModal({ structure, years, onClose, onDone }) {
  const [yearId, setYearId] = useState(structure.academicYear.id);
  const year = years.find((y) => y.id === yearId);
  const [termId, setTermId] = useState('');
  const [name, setName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [classId, setClassId] = useState('');
  const otherYear = yearId !== structure.academicYear.id;
  const classes = useAsync(() => (otherYear && structure.class ? feeService.options(yearId).then((x) => x.classes) : Promise.resolve([])), `${yearId}`);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await feeService.copyStructure(structure.id, { termId, name: name || null, dueDate: dueDate || null, classId: classId || null }));
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Copy ${structure.name}`} description="Makes a new, unlocked structure with the same fees. Deactivated fee items are left out." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="copy-structure" loading={busy} disabled={!termId}>Copy</Button></>}>
      <form id="copy-structure" className={styles.stack} onSubmit={submit}>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.row}>
          <Select label="Academic year" value={yearId} options={yearOptions(years.filter((y) => !y.archivedAt))} onChange={(e) => { setYearId(e.target.value); setTermId(''); setClassId(''); }} />
          <Select label="Term" required value={termId} placeholder="Choose a term" options={termOptions(year)} onChange={(e) => setTermId(e.target.value)} error={errors.termId} />
        </div>
        {otherYear && structure.class && (
          <Select label="Class in that year" value={classId} placeholder={`Same name (${structure.class.name})`} options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} onChange={(e) => setClassId(e.target.value)} error={errors.classId} />
        )}
        <Input label="New name (optional)" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder={structure.name} error={errors.name} />
        <Input label="Due date (optional)" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} error={errors.dueDate} />
      </form>
    </Modal>
  );
}
