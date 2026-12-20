import { useState } from 'react';
import { COMMON_CURRENCIES, DEFAULT_PRICING, MAX_TRIAL_MONTHS, toCents } from '@smc/shared';
import { platformService } from '../../services/platformService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import Input from '../../components/common/Input.jsx';
import Modal from '../../components/common/Modal.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import styles from './Platform.module.css';

const centsToInput = (c) => (Number.isInteger(c) ? (c / 100).toFixed(2) : '');

const toForm = (plan) => ({
  code: plan?.code ?? '',
  name: plan?.name ?? '',
  description: plan?.description ?? '',
  newUserPrice: centsToInput(plan?.newUserPriceCents ?? DEFAULT_PRICING.newUserPriceCents),
  monthlyUserPrice: centsToInput(plan?.monthlyUserPriceCents ?? DEFAULT_PRICING.monthlyUserPriceCents),
  trialMonths: String(plan?.trialMonths ?? DEFAULT_PRICING.trialMonths),
  currency: plan?.currency ?? 'USD',
  isActive: plan?.isActive ?? true,
});

const TRIALS = Array.from({ length: MAX_TRIAL_MONTHS + 1 }, (_, m) => ({
  value: String(m),
  label: m === 0 ? 'No free trial' : m === 1 ? '1 month' : `${m} months`,
}));

/**
 * Create or edit a per-user subscription plan (super administrators only; the
 * API enforces it). Prices are per billable user (parents are free), typed in
 * currency units and sent as whole cents. Editing a plan never changes what
 * schools already owe.
 */
export default function PlanModal({ open, plan, onClose, onSaved }) {
  const editing = Boolean(plan);
  const [form, setForm] = useState(() => toForm(plan));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const bind = (key) => ({
    value: form[key],
    error: errors[key],
    onChange: (e) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
    },
  });

  async function submit(e) {
    e.preventDefault();
    setError('');
    const newUserPriceCents = toCents(form.newUserPrice);
    const monthlyUserPriceCents = toCents(form.monthlyUserPrice);
    const local = {
      ...(newUserPriceCents === null || newUserPriceCents < 0 ? { newUserPrice: 'Enter a price, e.g. 2.00' } : {}),
      ...(monthlyUserPriceCents === null || monthlyUserPriceCents < 0 ? { monthlyUserPrice: 'Enter a price, e.g. 0.50' } : {}),
    };
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    const body = {
      name: form.name,
      description: form.description,
      newUserPriceCents,
      monthlyUserPriceCents,
      trialMonths: Number(form.trialMonths),
      currency: form.currency,
      isActive: form.isActive,
    };
    setBusy(true);
    try {
      const saved = editing ? await platformService.plans.update(plan.id, body) : await platformService.plans.create({ code: form.code, ...body });
      setBusy(false);
      onSaved(saved);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      if (fe.newUserPriceCents) fe.newUserPrice = fe.newUserPriceCents;
      if (fe.monthlyUserPriceCents) fe.monthlyUserPrice = fe.monthlyUserPriceCents;
      setErrors(fe);
      setError(err.status === 403 ? 'Only super administrators can change plans.' : Object.keys(fe).length ? '' : err.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={editing ? `Edit ${plan.name}` : 'New subscription plan'}
      description={editing ? 'Changes apply to new subscriptions and renewals. Schools keep the price they already owe.' : 'Schools choose a plan when they register or renew.'}
      size="lg"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="plan-form" loading={busy}>{editing ? 'Save plan' : 'Create plan'}</Button>
        </>
      }
    >
      <form id="plan-form" className={styles.modalForm} onSubmit={submit} noValidate>
        {error && <Notification type="error">{error}</Notification>}
        <div className={styles.two}>
          <Input label="Name" required maxLength={100} {...bind('name')} />
          <Input
            label="Code"
            required={!editing}
            disabled={editing}
            maxLength={30}
            hint={editing ? "A plan's code can't change" : 'Lower-case letters, numbers and dashes, e.g. standard'}
            {...bind('code')}
          />
        </div>
        <Input label="Description" as="textarea" maxLength={500} {...bind('description')} />
        <div className={styles.two}>
          <Input
            label={`First month, per user (${form.currency})`}
            required
            inputMode="decimal"
            hint="Charged once for each user, in the first month they are billed"
            {...bind('newUserPrice')}
          />
          <Input
            label={`Each month after, per user (${form.currency})`}
            required
            inputMode="decimal"
            hint="Parents are never billed"
            {...bind('monthlyUserPrice')}
          />
        </div>
        <div className={styles.two}>
          <Select label="Free trial" required hint="Schools choose the trial or to pay now when they register" options={TRIALS} {...bind('trialMonths')} />
          <Select label="Currency" required options={COMMON_CURRENCIES.map((c) => ({ value: c, label: c }))} {...bind('currency')} />
        </div>
        <div className={styles.two}>
          <Checkbox
            label="Available for new registrations and renewals"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
          />
        </div>
      </form>
    </Modal>
  );
}
