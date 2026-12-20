import { useEffect, useState } from 'react';
import { KeyRound, Link2, Power, Save, ShieldCheck, Unlink, UserPlus } from 'lucide-react';
import { ROLE_LABELS, guardianFullName, parentAccountCreateSchema, parentAccountUpdateSchema, zodErrorPaths } from '@smc/shared';
import { guardianService } from '../../../services/guardianService.js';
import { fieldErrorsFrom } from '../../../utils/errors.js';
import { formatDateTime } from '../../../utils/format.js';
import Badge from '../../../components/common/Badge.jsx';
import Button from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import ConfirmationModal from '../../../components/common/ConfirmationModal.jsx';
import DetailList from '../../../components/common/DetailList.jsx';
import Input from '../../../components/common/Input.jsx';
import Notification from '../../../components/common/Notification.jsx';
import OneTimePassword from '../../../components/common/OneTimePassword.jsx';
import SegmentedControl from '../../../components/common/SegmentedControl.jsx';
import Select from '../../../components/common/Select.jsx';
import AccountStatusBadge from './AccountStatusBadge.jsx';
import styles from './ParentAccountCard.module.css';

function CreateParentAccount({ guardian, onCreated }) {
  const [mode, setMode] = useState('new');
  const [form, setForm] = useState({ email: guardian.email ?? '', username: '', password: '' });
  const [passwordMode, setPasswordMode] = useState('generate');
  const [linkable, setLinkable] = useState(null);
  const [userId, setUserId] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [suggest, setSuggest] = useState(null); // an existing account with the typed email
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode === 'link' && !linkable) guardianService.linkableAccounts().then(setLinkable, (err) => setError(err.message));
  }, [mode, linkable]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function linkSuggested() {
    setSaving(true);
    setError(null);
    try {
      const { account } = await guardianService.linkAccount(guardian.id, suggest.id);
      onCreated(account, null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setSuggest(null);
    if (mode === 'link' && !userId) return setErrors({ userId: 'Choose an account' });
    let body;
    if (mode === 'new') {
      const check = parentAccountCreateSchema.safeParse({ ...form, password: passwordMode === 'type' ? form.password : '' });
      if (!check.success) return setErrors(zodErrorPaths(check.error));
      body = check.data;
    }
    setSaving(true);
    try {
      if (mode === 'link') {
        const { account } = await guardianService.linkAccount(guardian.id, userId);
        onCreated(account, null);
      } else {
        const { account, temporaryPassword } = await guardianService.createAccount(guardian.id, body);
        onCreated(account, temporaryPassword);
      }
    } catch (err) {
      if (err.code === 'EMAIL_HAS_ACCOUNT' && err.details?.account) {
        setSuggest(err.details.account);
        return;
      }
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className={styles.stack}>
      <p className={styles.muted}>
        {guardianFullName(guardian)} has no parent account. A guardian doesn't need one to be on record; create one when they should sign in to follow their children.
      </p>
      <SegmentedControl label="Account" hideLabel size="sm" options={[{ value: 'new', label: 'New account' }, { value: 'link', label: 'Link existing' }]} value={mode} onChange={setMode} />
      {error && <Notification type="error">{error}</Notification>}
      {suggest && (
        <Notification type="info" title="This email already has an account">
          <div className={styles.stack}>
            <p>
              It belongs to {suggest.name}'s {ROLE_LABELS[suggest.role]} account. Link it to this guardian so they keep one sign-in: their
              {suggest.role === 'parent' ? '' : ` ${ROLE_LABELS[suggest.role].toLowerCase()} access stays the same and they`} also see their children under My Children.
            </p>
            <div><Button size="sm" variant="primary" icon={Link2} loading={saving} onClick={linkSuggested}>Link {suggest.name}'s account</Button></div>
          </div>
        </Notification>
      )}
      {mode === 'new' ? (
        <>
          <Input label="Email" required type="email" autoComplete="off" value={form.email} error={errors.email} onChange={set('email')} hint="They sign in with this (or the username)" />
          <Input label="Username" autoComplete="off" value={form.username} error={errors.username} onChange={set('username')} hint="Optional, e.g. g.moyo" />
          <SegmentedControl
            label="First password"
            size="sm"
            options={[{ value: 'generate', label: 'Set automatically' }, { value: 'type', label: "I'll type one" }]}
            value={passwordMode}
            onChange={setPasswordMode}
          />
          {passwordMode === 'generate' && (
            <p className={styles.muted}>
              Made as set in Settings → Registration (a secure random password unless your school chose surnames) and shown once after saving. They must choose their own password at first sign-in.
            </p>
          )}
          {passwordMode === 'type' && (
            <Input label="Temporary password" type="password" autoComplete="new-password" value={form.password} error={errors.password} onChange={set('password')} hint="At least 8 characters. They must change it at first sign-in." />
          )}
          <p className={styles.muted}>The account gets the Parent role in this school only. Parent accounts are free: they don't count toward the subscription.</p>
          <div className={styles.buttons}>
            <Button type="submit" variant="primary" icon={UserPlus} loading={saving} loadingText="Creating…">Create parent account</Button>
          </div>
        </>
      ) : (
        <>
          <Select
            label="Existing account"
            placeholder={linkable ? (linkable.length ? 'Choose an account' : 'No accounts to link') : 'Loading…'}
            options={(linkable ?? []).map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName} · ${u.email} · ${ROLE_LABELS[u.role]}${u.isActive ? '' : ' (inactive)'}` }))}
            value={userId}
            error={errors.userId}
            onChange={(e) => setUserId(e.target.value)}
            hint="Parent accounts, or the account of a staff member who is also a parent (their access doesn't change)."
          />
          <div className={styles.buttons}>
            <Button type="submit" variant="primary" icon={Link2} loading={saving} loadingText="Linking…" disabled={!linkable?.length}>Link account</Button>
          </div>
        </>
      )}
    </form>
  );
}

/**
 * The guardian's parent sign-in account (admins only): create or link one,
 * change its email / username, switch it on or off, reset the password.
 * Passwords are never shown, except a new temporary one, once.
 */
export default function ParentAccountCard({ guardian, onChange, highlight = false }) {
  const account = guardian.account;
  const [secret, setSecret] = useState(null);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const name = guardianFullName(guardian);
  const staffAccount = account && account.role !== 'parent';

  useEffect(() => {
    if (account) setForm({ email: account.email, username: account.username ?? '' });
  }, [account]);

  async function save(e) {
    e.preventDefault();
    const check = parentAccountUpdateSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setNotice(null);
    try {
      const { account: updated } = await guardianService.updateAccount(guardian.id, check.data);
      onChange(updated);
      setNotice({ type: 'success', text: 'Account saved.' });
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setNotice({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  return (
    <Card id="parent-account" title="Parent account" subtitle="Sign-in for this guardian" icon={ShieldCheck} className={highlight ? styles.highlight : undefined}>
      <div className={styles.stack}>
        {secret && <OneTimePassword password={secret} who={name} onDone={() => setSecret(null)} />}
        {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
        {!account ? (
          <CreateParentAccount
            guardian={guardian}
            onCreated={(acc, temp) => {
              onChange(acc);
              if (temp) setSecret(temp);
              setNotice({ type: 'success', text: temp ? 'Parent account created.' : 'Account ready. They must change the password at first sign-in.' });
            }}
          />
        ) : staffAccount ? (
          <>
            <div className={styles.row}>
              <AccountStatusBadge account={account} />
              <Badge tone="primary">{ROLE_LABELS[account.role]}</Badge>
            </div>
            <p className={styles.muted}>
              {name} signs in with their {ROLE_LABELS[account.role]} account ({account.email}). They keep that access and also see their children under My Children. Passwords and status of this account are managed in Teachers & Staff or their own profile, not here.
            </p>
            <div className={styles.buttons}>
              <Button icon={Unlink} onClick={() => setConfirm('unlink')}>Unlink account</Button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.row}>
              <AccountStatusBadge account={account} />
              <Badge tone="primary">Parent</Badge>
              {account.mustChangePassword && <Badge tone="accent">Must change password at next sign-in</Badge>}
            </div>
            <DetailList
              items={[
                { label: 'Last sign-in', value: account.lastLoginAt ? formatDateTime(account.lastLoginAt) : 'Never signed in' },
                { label: 'Created', value: formatDateTime(account.createdAt) },
                { label: 'Password', value: 'Hidden: stored encrypted, never shown.' },
              ]}
            />
            {form && (
              <form onSubmit={save} noValidate className={styles.stack}>
                <Input label="Email" type="email" value={form.email} error={errors.email} onChange={set('email')} />
                <Input label="Username" value={form.username} error={errors.username} onChange={set('username')} hint="Optional" />
                <div className={styles.buttons}>
                  <Button variant="ghost" icon={Unlink} onClick={() => setConfirm('unlink')}>Unlink</Button>
                  <Button icon={KeyRound} onClick={() => setConfirm('reset')} disabled={!account.isActive}>Reset password</Button>
                  <Button icon={Power} onClick={() => setConfirm('toggle')}>{account.isActive ? 'Deactivate' : 'Activate'}</Button>
                  <Button type="submit" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save</Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      <ConfirmationModal
        open={confirm === 'unlink'}
        onClose={() => setConfirm(null)}
        title="Unlink this account?"
        icon={Unlink}
        confirmLabel="Unlink"
        busyLabel="Unlinking…"
        onConfirm={async () => {
          await guardianService.unlinkAccount(guardian.id);
          setConfirm(null);
          onChange(null);
          setNotice({ type: 'success', text: 'Account unlinked. It still exists; link it again or create a new one.' });
        }}
      >
        <p>
          The account stays as it is{staffAccount ? '' : ' (deactivate it first if they should no longer sign in)'}, but it will no longer show {name}'s children under My Children.
        </p>
      </ConfirmationModal>
      <ConfirmationModal
        open={confirm === 'reset'}
        onClose={() => setConfirm(null)}
        title="Reset password?"
        tone="primary"
        icon={KeyRound}
        confirmLabel="Reset password"
        busyLabel="Resetting…"
        onConfirm={async () => {
          const { temporaryPassword } = await guardianService.resetPassword(guardian.id);
          setConfirm(null);
          setSecret(temporaryPassword);
          onChange({ ...account, mustChangePassword: true });
        }}
      >
        <p>{name} will be signed out everywhere and given a new random password, shown to you once. They must choose their own at next sign-in.</p>
      </ConfirmationModal>
      <ConfirmationModal
        open={confirm === 'toggle'}
        onClose={() => setConfirm(null)}
        title={account?.isActive ? 'Deactivate parent account?' : 'Activate parent account?'}
        tone={account?.isActive ? 'danger' : 'primary'}
        icon={Power}
        confirmLabel={account?.isActive ? 'Deactivate' : 'Activate'}
        onConfirm={async () => {
          const { account: updated } = await guardianService.updateAccount(guardian.id, { isActive: !account.isActive });
          setConfirm(null);
          onChange(updated);
          setNotice({ type: 'success', text: updated.isActive ? 'Account activated.' : 'Account deactivated and signed out everywhere.' });
        }}
      >
        <p>
          {account?.isActive
            ? `${name} won't be able to sign in until the account is activated again. The guardian record and links to children are kept.`
            : `${name} will be able to sign in again.`}
        </p>
      </ConfirmationModal>
    </Card>
  );
}
