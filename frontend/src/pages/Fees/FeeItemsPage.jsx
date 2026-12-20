import { useState } from 'react';
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { FEE_CATEGORIES, FEE_CATEGORY_LABELS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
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
import Switch from '../../components/common/Switch.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import { AmountInput } from './components/FeeBits.jsx';
import { centsToInput, inputToCents, money, useFeeOptions } from './useFees.js';
import styles from './Fees.module.css';

/** The school's kinds of charges. Amounts are set per fee structure; the default only pre-fills it. */
export default function FeeItemsPage() {
  const list = useAsync(() => feeService.items());
  const opts = useFeeOptions('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState(null);
  const canConfigure = opts.data?.access.canConfigure;
  const done = (msg) => { setEditing(null); setDeleting(null); setNotice(msg); list.reload(); };
  const items = list.data?.items ?? [];

  return (
    <FeesFrame title="Fee items" description="The kinds of charges your school makes. Each school sets its own; nothing is preset." actions={canConfigure && <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add fee item</Button>}>
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {opts.data && !canConfigure && <Notification type="info">Only administrators can change fee items in your school.</Notification>}
      {list.loading && !list.data ? <LoadingSpinner block label="Loading fee items…" /> : list.error ? <Notification type="error">{list.error.message}</Notification> : !items.length ? (
        <EmptyState icon={Tags} title="No fee items yet" actions={canConfigure && <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Add fee item</Button>}>
          For example tuition, examination, development levy, sports, transport or boarding.
        </EmptyState>
      ) : (
        <Card padded={false} title={`${items.length} fee item${items.length === 1 ? '' : 's'}`}>
          <DataTable
            columns={[
              { key: 'name', header: 'Fee', primary: true, render: (f) => <span className={styles.cellMain}><strong>{f.name}</strong>{f.description && <span className={styles.small}>{f.description}</span>}</span> },
              { key: 'cat', header: 'Category', render: (f) => f.categoryLabel },
              { key: 'amount', header: 'Default amount', align: 'right', render: (f) => <span className={styles.num}>{f.defaultAmountCents == null ? '—' : money(f.defaultAmountCents, f.currency)}</span> },
              { key: 'used', header: 'Used in', render: (f) => <span className={styles.small}>{f.structures} structure{f.structures === 1 ? '' : 's'} · {f.invoiceLines} invoice line{f.invoiceLines === 1 ? '' : 's'}</span> },
              { key: 'status', header: 'Status', render: (f) => <Badge tone={f.isActive ? 'success' : 'neutral'} dot>{f.isActive ? 'Active' : 'Inactive'}</Badge> },
              {
                key: 'actions', header: '', render: (f) => canConfigure && (
                  <span className={styles.actions}>
                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(f)}>Edit</Button>
                    {!f.structures && !f.invoiceLines && <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Delete ${f.name}`} onClick={() => setDeleting(f)} />}
                  </span>
                ),
              },
            ]}
            rows={items}
          />
        </Card>
      )}
      {editing && opts.data && <ItemModal item={editing.id ? editing : null} currencies={opts.data.currencies} onClose={() => setEditing(null)} onSaved={(f) => done(`${f.name} saved.`)} />}
      <ConfirmationModal open={Boolean(deleting)} onClose={() => setDeleting(null)} title={`Delete ${deleting?.name}?`} confirmLabel="Delete" onConfirm={async () => { await feeService.deleteItem(deleting.id); done(`${deleting.name} deleted.`); }}>
        It has never been used. Items used in structures or invoices are deactivated instead.
      </ConfirmationModal>
    </FeesFrame>
  );
}

function ItemModal({ item, currencies, onClose, onSaved }) {
  const [form, setForm] = useState({ name: item?.name ?? '', description: item?.description ?? '', category: item?.category ?? 'tuition', amount: centsToInput(item?.defaultAmountCents), currency: item?.currency ?? currencies[0], isActive: item?.isActive ?? true });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e) => {
    e.preventDefault();
    const cents = inputToCents(form.amount);
    if (Number.isNaN(cents)) { setErrors({ defaultAmountCents: 'Enter an amount like 150 or 150.50' }); return; }
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const body = { name: form.name, description: form.description, category: form.category, defaultAmountCents: cents, currency: form.currency, isActive: form.isActive };
      onSaved(item ? await feeService.updateItem(item.id, body) : await feeService.createItem(body));
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={item ? `Edit ${item.name}` : 'Add a fee item'} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="fee-item" loading={saving}>Save</Button></>}>
      <form id="fee-item" className={styles.stack} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <Input label="Fee name" required maxLength={100} value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder="e.g. Tuition" />
        <Input label="Description (optional)" maxLength={255} value={form.description} onChange={(e) => set('description', e.target.value)} />
        <div className={styles.row}>
          <Select label="Category" value={form.category} options={FEE_CATEGORIES.map((c) => ({ value: c, label: FEE_CATEGORY_LABELS[c] }))} onChange={(e) => set('category', e.target.value)} />
          <Select label="Currency" value={form.currency} options={currencies.map((c) => ({ value: c, label: c }))} onChange={(e) => set('currency', e.target.value)} error={errors.currency} />
        </div>
        <AmountInput label="Default amount (optional)" currency={form.currency} value={form.amount} onChange={(v) => set('amount', v)} error={errors.defaultAmountCents} hint="Pre-fills fee structures; each structure sets its own amount." />
        <Switch label="Active" hint="Inactive items can't be added to new fee structures." checked={form.isActive} onChange={(v) => set('isActive', v)} />
        {item && <p className={styles.small}>Changing a fee item never changes invoices already made: they keep their own copy.</p>}
      </form>
    </Modal>
  );
}
