import { useState } from 'react';
import { Copy } from 'lucide-react';
import Button from './Button.jsx';
import Notification from './Notification.jsx';
import styles from './OneTimePassword.module.css';

/**
 * A new temporary password, shown once with a copy button. The API returns it
 * a single time and stores only its hash, so it can't be shown again.
 */
export default function OneTimePassword({ password, who = 'the user', onDone }) {
  const [copied, setCopied] = useState(false);
  return (
    <Notification type="warning" title="First sign-in password">
      <div className={styles.stack}>
        <p>Give this password to {who} privately. They must choose their own password the first time they sign in (Profile menu → Change password afterwards). Reset it if they can't sign in.</p>
        <div className={styles.secret}>
          <code>{password}</code>
          <Button size="sm" icon={Copy} onClick={() => navigator.clipboard?.writeText(password).then(() => setCopied(true), () => {})}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <div><Button size="sm" variant="ghost" onClick={onDone}>I've noted it</Button></div>
      </div>
    </Notification>
  );
}
