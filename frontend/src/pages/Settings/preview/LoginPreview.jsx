import { useMemo } from 'react';
import { computeThemeVars } from '@smc/shared';
import { loginPanelStyle } from '../../../utils/loginPanel.js';
import { cx } from '../../../utils/cx.js';
import SchoolLogo from '../../../components/common/SchoolLogo.jsx';
import styles from './LoginPreview.module.css';

/** The sign-in page as people will see it after typing the school's code. */
export default function LoginPreview({ appearance, mode, loginPage, name, motto, description, logoUrl, backgroundUrl }) {
  const vars = useMemo(() => computeThemeVars(appearance, mode), [appearance, mode]);
  const shownName = loginPage.displayName || name || 'Your school';
  return (
    <div className={styles.frame} style={vars} aria-label="Preview of your sign-in page">
      <div
        className={cx(styles.brand, backgroundUrl && styles.withImage)}
        style={loginPanelStyle(loginPage.backgroundColor || null, backgroundUrl)}
      >
        <div className={styles.brandTop}>
          <SchoolLogo url={logoUrl} size={22} />
          <span className={styles.brandName}>{shownName}</span>
        </div>
        <div>
          <p className={styles.headline}>Everything your school runs on, <span className={styles.accent}>in one place.</span></p>
          {loginPage.showMotto && motto && <p className={styles.motto}>“{motto}”</p>}
          {description && <p className={styles.description}>{description}</p>}
        </div>
      </div>
      <div className={styles.form}>
        <SchoolLogo url={logoUrl} size={30} />
        <p className={styles.school}>{shownName}</p>
        <p className={styles.title}>{loginPage.welcomeMessage || 'Welcome back'}</p>
        <p className={styles.subtitle}>{loginPage.description || 'Sign in to continue to your school workspace.'}</p>
        <span className={styles.input}>School code</span>
        <span className={styles.input}>Username or email</span>
        <span className={styles.input}>Password</span>
        <span className={styles.button}>Sign in</span>
      </div>
    </div>
  );
}
