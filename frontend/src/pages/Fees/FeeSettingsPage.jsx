import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FEE_CURRENCY_SUGGESTIONS } from '@smc/shared';
import { feeService } from '../../services/feeService.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Badge from '../../components/common/Badge.jsx';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import Select from '../../components/common/Select.jsx';
import Switch from '../../components/common/Switch.jsx';
import FeesFrame from './components/FeesFrame.jsx';
import styles from './Fees.module.css';

/** /fees/settings (admins): currencies, who manages fees, family visibility, due dates, numbering and reminders. */
export default function FeeSettingsPage() {
  const res = useAsync(() => feeService.settings());
  const [form, setForm] = useState(null);
  const [pick, setPick] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (res.data && !form) {
      const s = res.data.settings;
      setForm({ ...s, currencies: s.currencies.length ? s.currencies : [s.mainCurrency] });
    }
  }, [res.data, form]);

  if (!form) return <FeesFrame title="Fee settings">{res.error ? <Notification type="error">{res.error.message}</Notification> : <LoadingSpinner block label="Loading…" />}</FeesFrame>;
  const canEdit = res.data.access.canApprove;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const addCurrency = (code) => {
    const c = code.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(c) && !form.currencies.includes(c)) set({ currencies: [...form.currencies, c] });
    setPick('');
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const { settings } = await feeService.saveSettings({
        currencies: form.currencies, bursarManagesFees: form.bursarManagesFees, guardiansSeeFees: form.guardiansSeeFees, studentsSeeFees: form.studentsSeeFees,
        defaultDueDays: Number(form.defaultDueDays), remindersEnabled: form.remindersEnabled, autoReminders: form.autoReminders,
        dueSoonDays: Number(form.dueSoonDays), overdueRepeatDays: Number(form.overdueRepeatDays), invoicePrefix: form.invoicePrefix, receiptPrefix: form.receiptPrefix,
      });
      setForm({ ...settings, currencies: settings.currencies.length ? settings.currencies : [settings.mainCurrency] });
      setNotice('Fee settings saved.');
    } catch (err) {
      setErrors(fieldErrorsFrom(err));
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FeesFrame title="Fee settings" description="How your school runs fees. Nothing here changes invoices or receipts already made.">
      {notice && <Notification type="success" onClose={() => setNotice(null)}>{notice}</Notification>}
      {error && <Notification type="error" onClose={() => setError(null)}>{error}</Notification>}
      {!canEdit && <Notification type="info">Only administrators can change fee settings.</Notification>}
      <form className={styles.half} onSubmit={save} noValidate>
        <div className={styles.stack}>
          <Card title="Currencies" subtitle="The currencies your school charges fees in. Each invoice, payment and total uses one currency; they are never converted or added together.">
            <div className={styles.stack}>
              <div className={styles.childTabs}>
                {form.currencies.map((c, i) => (
                  <Badge key={c} tone={i === 0 ? 'primary' : 'neutral'}>{c}{i === 0 ? ' · main' : ''}{canEdit && form.currencies.length > 1 && <button type="button" className={styles.chipRemove} aria-label={`Remove ${c}`} onClick={() => set({ currencies: form.currencies.filter((x) => x !== c) })}><X size={12} aria-hidden="true" /></button>}</Badge>
                ))}
              </div>
              {errors.currencies && <p className={styles.danger}>{errors.currencies}</p>}
              {canEdit && form.currencies.length < 5 && (
                <div className={styles.filters}>
                  <Select label="Add a currency" value={pick} placeholder="Choose…" options={FEE_CURRENCY_SUGGESTIONS.filter((c) => !form.currencies.includes(c.code)).map((c) => ({ value: c.code, label: c.label }))} onChange={(e) => addCurrency(e.target.value)} />
                  <Input label="Or type a code" maxLength={3} placeholder="e.g. MZN" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCurrency(e.currentTarget.value); e.currentTarget.value = ''; } }} hint="ISO 4217, press Enter" />
                </div>
              )}
              <p className={styles.small}>The first is the main currency (used to pre-fill forms). A currency still owed on can't be removed. ZiG is ZWG.</p>
            </div>
          </Card>
          <Card title="Who can do what">
            <div className={styles.stack}>
              <Switch label="Bursars manage fee items and structures" hint="Bursars always record payments, invoice and request adjustments. Only administrators approve adjustments, reverse payments, cancel issued invoices and change these settings." checked={form.bursarManagesFees} disabled={!canEdit} onChange={(v) => set({ bursarManagesFees: v })} />
            </div>
          </Card>
          <Card title="Who can see fee balances" subtitle="Outstanding balances, invoices, receipts and statements in the family Fees page">
            <div className={styles.stack}>
              <Switch
                label="Parents and guardians"
                hint="Guardians with a parent account see their own children's fees and get fee notifications (invoices, payments, reminders)."
                checked={form.guardiansSeeFees}
                disabled={!canEdit}
                onChange={(v) => set({ guardiansSeeFees: v })}
              />
              <Switch
                label="Students"
                hint="Students with a sign-in account see only their own balance and get their own fee notifications."
                checked={form.studentsSeeFees}
                disabled={!canEdit}
                onChange={(v) => set({ studentsSeeFees: v })}
              />
              <p className={styles.small}>
                {form.guardiansSeeFees || form.studentsSeeFees
                  ? `Shown to ${[form.guardiansSeeFees && 'parents and guardians', form.studentsSeeFees && 'students'].filter(Boolean).join(' and ')}. `
                  : 'Only administrators and bursars see fees. '}
                Administrators and bursars always see every student's fees; teachers never do.
              </p>
            </div>
          </Card>
        </div>
        <div className={styles.stack}>
          <Card title="Invoices and receipts">
            <div className={styles.stack}>
              <Input label="Days until due" type="number" min={0} max={365} value={form.defaultDueDays} disabled={!canEdit} onChange={(e) => set({ defaultDueDays: e.target.value })} error={errors.defaultDueDays} hint="When neither the invoice nor its fee structure gives a due date." />
              <div className={styles.row}>
                <Input label="Invoice number prefix" maxLength={8} value={form.invoicePrefix} disabled={!canEdit} onChange={(e) => set({ invoicePrefix: e.target.value.toUpperCase() })} error={errors.invoicePrefix} hint={`${form.invoicePrefix || 'INV'}-${new Date().getFullYear()}-00001`} />
                <Input label="Receipt number prefix" maxLength={8} value={form.receiptPrefix} disabled={!canEdit} onChange={(e) => set({ receiptPrefix: e.target.value.toUpperCase() })} error={errors.receiptPrefix} hint={`${form.receiptPrefix || 'RCT'}-${new Date().getFullYear()}-00001`} />
              </div>
            </div>
          </Card>
          <Card title="Payment reminders" subtitle="In-app notifications to guardians with an account. Each invoice is reminded once when due soon, then once per overdue period, never twice for the same stage.">
            <div className={styles.stack}>
              <Switch label="Reminders on" checked={form.remindersEnabled} disabled={!canEdit} onChange={(v) => set({ remindersEnabled: v })} />
              <Switch label="Send automatically" hint="Checked every hour. Off: send them yourself from Outstanding balances." checked={form.autoReminders} disabled={!canEdit || !form.remindersEnabled} onChange={(v) => set({ autoReminders: v })} />
              <div className={styles.row}>
                <Input label="'Due soon' reminder, days before" type="number" min={1} max={60} value={form.dueSoonDays} disabled={!canEdit || !form.remindersEnabled} onChange={(e) => set({ dueSoonDays: e.target.value })} error={errors.dueSoonDays} />
                <Input label="Repeat overdue reminders every … days" type="number" min={1} max={90} value={form.overdueRepeatDays} disabled={!canEdit || !form.remindersEnabled} onChange={(e) => set({ overdueRepeatDays: e.target.value })} error={errors.overdueRepeatDays} />
              </div>
            </div>
          </Card>
          {canEdit && <div className={`${styles.actions} ${styles.end}`}><Button variant="primary" type="submit" loading={saving}>Save settings</Button></div>}
        </div>
      </form>
    </FeesFrame>
  );
}
