import { useState } from 'react';
import { Copy } from 'lucide-react';
import Badge from '../common/Badge.jsx';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';
import Notification from '../common/Notification.jsx';
import styles from './NewAccountsModal.module.css';

const STATUS = {
  created: { tone: 'success', label: 'Account created' },
  linked: { tone: 'primary', label: 'Existing account linked' },
  missing_email: { tone: 'neutral', label: 'No account yet' },
  email_in_use: { tone: 'error', label: 'No account made' },
  not_requested: { tone: 'neutral', label: 'No account' },
};

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button size="sm" variant="ghost" icon={Copy} onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})}>
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

/**
 * Shown once after a registration: the sign-in accounts the API created with
 * it (lib/autoAccounts.js). First passwords exist only in this response (the
 * database keeps a hash), so they are shown here once with a copy button.
 */
export default function NewAccountsModal({ open, title = 'Registration saved', summary, accounts = [], schoolCode, onClose }) {
  const withPasswords = accounts.filter((a) => a.temporaryPassword);
  const copyAll = withPasswords
    .map((a) => `${a.name} (${a.roleLabel})\nSchool code: ${schoolCode}\nEmail: ${a.email}\nTemporary password: ${a.temporaryPassword}`)
    .join('\n\n');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={summary}
      size="lg"
      footer={
        <>
          {withPasswords.length > 1 && <CopyButton text={copyAll} />}
          <Button variant="primary" onClick={onClose}>{withPasswords.length ? "I've noted the passwords" : 'Continue'}</Button>
        </>
      }
    >
      <div className={styles.stack}>
        {withPasswords.length > 0 && (
          <Notification type="warning" title="Shown only once">
            Give each person their sign-in details privately. They sign in with the school code, their email and this temporary
            password, and must choose their own password straight away. If a password is lost, reset it from User Accounts.
          </Notification>
        )}
        <ul className={styles.list}>
          {accounts.map((a) => {
            const s = STATUS[a.status] ?? STATUS.not_requested;
            return (
              <li key={`${a.person}-${a.personId}`} className={styles.item}>
                <div className={styles.head}>
                  <div>
                    <p className={styles.name}>{a.name}</p>
                    <p className={styles.muted}>{a.roleLabel ? `${a.roleLabel} account` : 'No system access'}</p>
                  </div>
                  <Badge tone={s.tone} dot>{s.label}</Badge>
                </div>
                {a.temporaryPassword ? (
                  <dl className={styles.creds}>
                    <dt>School code</dt><dd><code>{schoolCode}</code></dd>
                    <dt>Email</dt><dd><code>{a.email}</code></dd>
                    <dt>Temporary password</dt>
                    <dd className={styles.secret}><code>{a.temporaryPassword}</code><CopyButton text={a.temporaryPassword} /></dd>
                  </dl>
                ) : (
                  a.message && <p className={styles.muted}>{a.message}</p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
