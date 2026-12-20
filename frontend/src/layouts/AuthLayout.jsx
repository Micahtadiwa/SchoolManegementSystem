import { CalendarCheck, ShieldCheck, Wallet } from 'lucide-react';
import { useSchool } from '../context/SchoolContext.jsx';
import SchoolLogo from '../components/common/SchoolLogo.jsx';
import { cx } from '../utils/cx.js';
import { loginPanelStyle } from '../utils/loginPanel.js';
import styles from './AuthLayout.module.css';

const YEAR = new Date().getFullYear();

const HIGHLIGHTS = [
  { icon: CalendarCheck, text: 'Attendance, timetables and results in one place' },
  { icon: Wallet, text: 'Fees, payments and financial reports' },
  { icon: ShieldCheck, text: 'Secure access for staff, parents and students' },
];

/**
 * Split-screen layout for sign-in: brand panel on the left, form on the right.
 * Shows the school's branding by default; pass `brand` (a Branding from
 * brandingService, or { name, logoUrl, motto }), `headline` and `highlights`
 * to override (the platform console does). A school's sign-in settings
 * (brand.loginPage: display name, background colour; brand.loginBackgroundUrl)
 * style the brand panel.
 */
export default function AuthLayout({ brand, headline, headlineAccent, highlights = HIGHLIGHTS, children }) {
  const { branding: schoolBranding } = useSchool();
  const branding = brand ?? schoolBranding;
  const login = branding?.loginPage;
  const name = login?.displayName || branding?.name || 'School Management System';
  const logo = branding?.loginLogoUrl ?? branding?.logoUrl;
  const showMotto = login?.showMotto !== false && branding?.motto;
  const bgImage = branding?.loginBackgroundUrl ?? null;

  return (
    <div className={styles.screen}>
      <aside
        className={cx(styles.brandPanel, bgImage && styles.withImage)}
        style={loginPanelStyle(login?.backgroundColor ?? null, bgImage)}
      >
        <div className={styles.brandTop}>
          <SchoolLogo url={logo} size={44} />
          <span className={styles.brandName}>{name}</span>
        </div>
        <div className={styles.brandBody}>
          <h2 className={styles.headline}>
            {headline ? <>{headline} {headlineAccent && <span className={styles.accent}>{headlineAccent}</span>}</> : <>Everything your school runs on, <span className={styles.accent}>in one place.</span></>}
          </h2>
          {showMotto && <p className={styles.motto}>“{branding.motto}”</p>}
          {branding?.description && <p className={styles.description}>{branding.description}</p>}
          <ul className={styles.highlights}>
            {highlights.map(({ icon: Icon, text }) => (
              <li key={text}>
                <span className={styles.highlightIcon}><Icon size={17} aria-hidden="true" /></span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className={styles.footnote}>© {YEAR} {name}</p>
      </aside>

      <main className={styles.formPanel}>{children}</main>
    </div>
  );
}
