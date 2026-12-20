import { useEffect, useState } from 'react';
import { KeyRound, Power, Save, ShieldCheck, UserPlus } from 'lucide-react';
import {
  studentAccountCreateSchema,
  studentAccountUpdateSchema,
  studentFullName,
  suggestStudentUsername,
  zodErrorPaths,
} from '@smc/shared';
import { studentService } from '../../../services/studentService.js';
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
import AccountStatusBadge from '../../Guardians/components/AccountStatusBadge.jsx';
import styles from './StudentAccountCard.module.css';

function CreateStudentAccount({ student, onCreated }) {
  const [form, setForm] = useState({ email: '', username: suggestStudentUsername(student.admissionNumber), password: '' });
  const [passwordMode, setPasswordMode] = useState('auto');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const check = studentAccountCreateSchema.safeParse({ ...form, password: passwordMode === 'type' ? form.password : '' });
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    try {
      const { account, temporaryPassword } = await studentService.createAccount(student.id, check.data);
      onCreated(account, temporaryPassword);
    } catch (err) {
      const fe = fieldErrorsFrom(err);
      setErrors(fe);
      if (!Object.keys(fe).length) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (student.archivedAt) {
    return <p className={styles.muted}>Archived students can't be given an account. Restore the student first.</p>;
  }

  return (
    <form onSubmit={submit} noValidate className={styles.stack}>
      <p className={styles.muted}>
        {studentFullName(student)} has no sign-in account. With one they can see their own timetable, attendance, published exams and results, report cards and notices.
      </p>
      {error && <Notification type="error">{error}</Notification>}
      <div className={styles.grid}>
        <Input label="Email" required type="email" autoComplete="off" value={form.email} error={errors.email} onChange={set('email')} hint="They sign in with this (or the username)" />
        <Input label="Username" autoComplete="off" value={form.username} error={errors.username} onChange={set('username')} hint="Optional. Suggested from the admission number." />
      </div>
      <SegmentedControl
        label="First password"
        size="sm"
        options={[{ value: 'auto', label: 'Set automatically' }, { value: 'type', label: "I'll type one" }]}
        value={passwordMode}
        onChange={setPasswordMode}
      />
      {passwordMode === 'auto' ? (
        <p className={styles.muted}>
          Made as set in Settings → Registration (a secure random password unless your school chose surnames) and shown once after saving. They must choose their own password at first sign-in.
        </p>
      ) : (
        <Input label="Temporary password" type="password" autoComplete="new-password" value={form.password} error={errors.password} onChange={set('password')} hint="At least 8 characters. They must change it at first sign-in." />
      )}
      <p className={styles.muted}>The account gets the Student role in this school only. Active student accounts count toward the school's monthly subscription.</p>
      <div className={styles.buttons}>
        <Button type="submit" variant="primary" icon={UserPlus} loading={saving} loadingText="Creating…">Create student account</Button>
      </div>
    </form>
  );
}

/**
 * The student's own sign-in account (admins only): create one, change its
 * email / username, switch it on or off, reset the password (a new random
 * one). The password is shown only right after it is set.
 */
export default function StudentAccountCard({ student, onChange }) {
  const account = student.account;
  const name = studentFullName(student);
  const [secret, setSecret] = useState(null);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    if (account) setForm({ email: account.email, username: account.username ?? '' });
  }, [account]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function save(e) {
    e.preventDefault();
    const check = studentAccountUpdateSchema.safeParse(form);
    if (!check.success) return setErrors(zodErrorPaths(check.error));
    setSaving(true);
    setNotice(null);
    try {
      const { account: updated } = await studentService.updateAccount(student.id, check.data);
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

  return (
    <Card title="Student account" subtitle="The student's own sign-in" icon={ShieldCheck}>
      <div className={styles.stack}>
        {secret && <OneTimePassword password={secret} who={name} onDone={() => setSecret(null)} />}
        {notice && <Notification type={notice.type} onClose={() => setNotice(null)}>{notice.text}</Notification>}
        {!account ? (
          <CreateStudentAccount
            student={student}
            onCreated={(acc, temp) => {
              onChange(acc);
              if (temp) setSecret(temp);
              setNotice({ type: 'success', text: 'Student account created. They must change the password at first sign-in.' });
            }}
          />
        ) : (
          <>
            <div className={styles.row}>
              <AccountStatusBadge account={account} />
              <Badge tone="primary">Student</Badge>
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
                <div className={styles.grid}>
                  <Input label="Email" type="email" value={form.email} error={errors.email} onChange={set('email')} />
                  <Input label="Username" value={form.username} error={errors.username} onChange={set('username')} hint="Optional" />
                </div>
                <div className={styles.buttons}>
                  <Button icon={KeyRound} onClick={() => setConfirm('reset')} disabled={!account.isActive}>Reset password</Button>
                  <Button icon={Power} onClick={() => setConfirm('toggle')} disabled={!account.isActive && Boolean(student.archivedAt)}>
                    {account.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button type="submit" variant="primary" icon={Save} loading={saving} loadingText="Saving…">Save</Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      <ConfirmationModal
        open={confirm === 'reset'}
        onClose={() => setConfirm(null)}
        title="Reset password?"
        tone="primary"
        icon={KeyRound}
        confirmLabel="Reset password"
        busyLabel="Resetting…"
        onConfirm={async () => {
          const { temporaryPassword } = await studentService.resetPassword(student.id);
          setConfirm(null);
          setSecret(temporaryPassword);
          onChange({ ...account, mustChangePassword: true });
        }}
      >
        <p>{name} will be signed out everywhere and is given a new random password, shown to you once. They must choose their own at next sign-in.</p>
      </ConfirmationModal>
      <ConfirmationModal
        open={confirm === 'toggle'}
        onClose={() => setConfirm(null)}
        title={account?.isActive ? 'Deactivate student account?' : 'Activate student account?'}
        tone={account?.isActive ? 'danger' : 'primary'}
        icon={Power}
        confirmLabel={account?.isActive ? 'Deactivate' : 'Activate'}
        onConfirm={async () => {
          const { account: updated } = await studentService.updateAccount(student.id, { isActive: !account.isActive });
          setConfirm(null);
          onChange(updated);
          setNotice({ type: 'success', text: updated.isActive ? 'Account activated.' : 'Account deactivated and signed out everywhere.' });
        }}
      >
        <p>
          {account?.isActive
            ? `${name} won't be able to sign in until the account is activated again. The student record is kept, and an inactive account doesn't count toward the subscription.`
            : `${name} will be able to sign in again.`}
        </p>
      </ConfirmationModal>
    </Card>
  );
}
