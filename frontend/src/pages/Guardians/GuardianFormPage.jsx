import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Contact, IdCard, Phone, RotateCcw, Save } from 'lucide-react';
import { GUARDIAN_TITLES, guardianCreateSchema, guardianDisplayName, guardianFullName, guardianSchema, zodErrorPaths } from '@smc/shared';
import { guardianService } from '../../services/guardianService.js';
import { fieldErrorsFrom } from '../../utils/errors.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import Checkbox from '../../components/common/Checkbox.jsx';
import NewAccountsModal from '../../components/accounts/NewAccountsModal.jsx';
import Input from '../../components/common/Input.jsx';
import LoadingSpinner from '../../components/common/LoadingSpinner.jsx';
import Notification from '../../components/common/Notification.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Select from '../../components/common/Select.jsx';
import styles from './Guardians.module.css';

const FIELDS = ['title', 'firstName', 'lastName', 'phone', 'altPhone', 'email', 'nationalId', 'occupation', 'address'];
const empty = () => Object.fromEntries(FIELDS.map((k) => [k, '']));
const fromGuardian = (g) => Object.fromEntries(FIELDS.map((k) => [k, g[k] ?? '']));

/** Add (/parents/new) or edit (/parents/:id/edit) a guardian. With an email, a new guardian's parent account is made with the record. */
export default function GuardianFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(editing ? null : empty());
  const [loadError, setLoadError] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Guardians already on record with the same phone or email (e.g. added when a child was registered).
  const [dupes, setDupes] = useState(null);
  const [createAccount, setCreateAccount] = useState(true);
  const [registered, setRegistered] = useState(null);

  useEffect(() => {
    if (!editing) return undefined;
    let cancelled = false;
    setLoadError(null);
    guardianService.get(id).then(
      (g) => !cancelled && setForm(fromGuardian(g)),
      (err) => !cancelled && setLoadError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [editing, id, reloadKey]);

  const field = (k) => ({
    value: form[k],
    error: errors[k],
    onChange: (e) => {
      setForm((f) => ({ ...f, [k]: e.target.value }));
      setErrors((x) => ({ ...x, [k]: undefined }));
    },
  });

  async function findDuplicates({ phone, email }) {
    const lists = await Promise.all([phone, email].filter(Boolean).map((q) => guardianService.list({ q, pageSize: 5 })));
    const seen = new Map();
    for (const g of lists.flatMap((l) => l.guardians)) seen.set(g.id, g);
    return [...seen.values()];
  }

  async function submit(e, { allowDuplicate = false } = {}) {
    e?.preventDefault();
    setError(null);
    const check = (editing ? guardianSchema : guardianCreateSchema).safeParse(editing ? form : { ...form, createAccount });
    if (!check.success) {
      setErrors(zodErrorPaths(check.error));
      setError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      if (!editing && !allowDuplicate) {
        const found = await findDuplicates(check.data);
        if (found.length) {
          setDupes(found);
          return;
        }
      }
      if (editing) {
        await guardianService.update(id, check.data);
        navigate(`/parents/${id}`, { state: { notice: 'Guardian details saved.' } });
      } else {
        const created = await guardianService.create(check.data);
        const next = { pathname: `/parents/${created.guardian.id}`, state: { notice: `${guardianFullName(created.guardian)} has been added. Link their children now, or later from this page.`, open: 'link' } };
        if (created.accounts?.[0]?.status !== 'not_requested') setRegistered({ ...created, next });
        else navigate(next.pathname, { state: next.state });
      }
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      setError(Object.keys(fe).length ? 'Please correct the highlighted fields.' : err.message);
    } finally {
      setSaving(false);
    }
  }

  const back = editing ? `/parents/${id}` : '/parents';
  if (loadError) {
    return (
      <div className={styles.page}>
        <Link to="/parents" className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> Parents & Guardians</Link>
        <Notification type="error" title={loadError.status === 404 ? 'Guardian not found' : 'Could not load the guardian'}>{loadError.message}</Notification>
        {loadError.status !== 404 && <div><Button icon={RotateCcw} onClick={() => setReloadKey((k) => k + 1)}>Try again</Button></div>}
      </div>
    );
  }
  if (!form) return <LoadingSpinner block label="Loading guardian…" />;

  return (
    <div className={styles.page}>
      <Link to={back} className={styles.back}><ArrowLeft size={14} aria-hidden="true" /> {editing ? 'Back to the guardian' : 'Parents & Guardians'}</Link>
      <PageHeader
        icon={Contact}
        title={editing ? `Edit ${guardianFullName(form) || 'guardian'}` : 'Add guardian'}
        description={editing ? 'Update contact details. Children and the parent account are managed on the profile.' : 'Save the guardian first; link children and create a parent account afterwards if needed.'}
      />
      <form onSubmit={submit} noValidate className={styles.form}>
        {error && <Notification type="error">{error}</Notification>}
        {dupes && (
          <Notification type="warning" title="This guardian may already be on record" onClose={() => setDupes(null)}>
            <div className={styles.stack}>
              <p>The same phone number or email is used by:</p>
              <ul className={styles.dupes}>
                {dupes.map((d) => (
                  <li key={d.id}>
                    <Link to={`/parents/${d.id}`}>{guardianDisplayName(d)}</Link> · {d.phone}
                    {d.email ? ` · ${d.email}` : ''} · {d.children.length ? d.children.map((c) => c.name).join(', ') : 'no children linked'}
                  </li>
                ))}
              </ul>
              <p>Open that guardian to link more children or create their account, instead of adding them twice.</p>
              <div><Button size="sm" onClick={() => submit(null, { allowDuplicate: true })} loading={saving}>Save as a new guardian anyway</Button></div>
            </div>
          </Notification>
        )}
        <Card title="Personal information" icon={IdCard}>
          <div className={styles.grid3}>
            <Select label="Title" placeholder="None" options={GUARDIAN_TITLES.map((t) => ({ value: t, label: t }))} {...field('title')} />
            <Input label="First name" required maxLength={100} autoComplete="off" {...field('firstName')} />
            <Input label="Surname" required maxLength={100} autoComplete="off" {...field('lastName')} />
            <Input label="National ID" maxLength={50} autoComplete="off" hint="Optional. Must be unique in your school." {...field('nationalId')} />
            <Input label="Occupation" maxLength={100} {...field('occupation')} />
          </div>
        </Card>
        <Card title="Contact details" icon={Phone}>
          <div className={styles.grid3}>
            <Input label="Phone number" required type="tel" maxLength={50} placeholder="e.g. +263 77 123 4567" {...field('phone')} />
            <Input label="Alternative phone" type="tel" maxLength={50} {...field('altPhone')} />
            <Input
              label="Email address"
              type="email"
              maxLength={254}
              hint={editing ? 'Optional. Used to sign in when they have a parent account.' : 'Optional. Their sign-in email for the parent account.'}
              {...field('email')}
            />
          </div>
          {!editing && (
            <div className={styles.spaced}>
              <Checkbox label="Create a parent sign-in account" checked={createAccount} onChange={(e) => setCreateAccount(e.target.checked)} />
              {createAccount && (
                <p className={styles.hint}>
                  {form.email
                    ? 'Made with the record. They sign in with the school code, this email and a temporary password shown after saving.'
                    : 'Needs an email address. Without one, create the account later on their profile.'}
                </p>
              )}
            </div>
          )}
          <div className={styles.spaced}>
            <Input as="textarea" rows={3} label="Physical address" maxLength={500} {...field('address')} />
          </div>
        </Card>
        <div className={styles.actionBar}>
          <Button variant="ghost" to={back} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" icon={Save} loading={saving} loadingText="Saving…">{editing ? 'Save changes' : 'Save guardian'}</Button>
        </div>
      </form>

      <NewAccountsModal
        open={Boolean(registered)}
        title="Guardian added"
        accounts={registered?.accounts}
        schoolCode={registered?.schoolCode}
        onClose={() => navigate(registered.next.pathname, { state: registered.next.state })}
      />
    </div>
  );
}
