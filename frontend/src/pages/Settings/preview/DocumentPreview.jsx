import { DOCUMENT_TYPES } from '@smc/shared';
import SchoolLogo from '../../../components/common/SchoolLogo.jsx';
import styles from './DocumentPreview.module.css';

const SAMPLE_ROWS = {
  report_card: [['Mathematics', '78', 'B'], ['English', '84', 'A'], ['Science', '71', 'B'], ['Shona', '88', 'A']],
  exam: [['Paper', '1 of 2'], ['Time allowed', '2 hours'], ['Candidate number', '________']],
  fee_receipt: [['Tuition, Term 2', '450.00'], ['Sports levy', '25.00'], ['Total paid', '475.00']],
  letter: [],
};

/**
 * A printed document's header, body and footer with the school's branding.
 * `doc` comes from getDocumentBranding() in packages/shared: the same values
 * the real documents will use. Paper is always white.
 */
export default function DocumentPreview({ doc }) {
  const brand = { '--doc-primary': doc.colors.primary, '--doc-on-primary': doc.colors.onPrimary, '--doc-accent': doc.colors.accent };
  const label = DOCUMENT_TYPES.find((d) => d.key === doc.type)?.label;

  if (doc.type === 'id_card') {
    return (
      <div className={styles.idWrap} aria-label={`Preview: ${label}`}>
        <div className={styles.idCard} style={brand}>
          <div className={styles.idTop}>
            {doc.showLogo && <SchoolLogo url={doc.logo} size={26} />}
            <div className={styles.idSchool}>
              <strong>{doc.schoolName || 'Your school'}</strong>
              {doc.motto && <span>{doc.motto}</span>}
            </div>
          </div>
          <div className={styles.idBody}>
            <span className={styles.photo} aria-hidden="true" />
            <div className={styles.idFields}>
              <span className={styles.idTitle}>{doc.title}</span>
              <span><b>Name</b> Tariro Moyo</span>
              <span><b>Class</b> Form 2B</span>
              <span><b>Adm. no.</b> HI01-2027-0042</span>
            </div>
          </div>
          {doc.contacts?.phone && <div className={styles.idFoot}>{doc.contacts.phone}</div>}
        </div>
      </div>
    );
  }

  const rows = SAMPLE_ROWS[doc.type] ?? [];
  const contacts = doc.contacts ? [doc.contacts.address, doc.contacts.phone, doc.contacts.email, doc.contacts.website].filter(Boolean) : [];

  return (
    <div className={styles.paper} style={brand} aria-label={`Preview: ${label}`}>
      <header className={styles.header}>
        {doc.showLogo && <SchoolLogo url={doc.logo} size={38} />}
        <div className={styles.school}>
          <strong className={styles.schoolName}>{doc.schoolName || 'Your school'}</strong>
          {doc.motto && <span className={styles.motto}>{doc.motto}</span>}
          {contacts.length > 0 && <span className={styles.contacts}>{contacts.join(' · ')}</span>}
        </div>
      </header>
      {doc.title && <div className={styles.titleBar}>{doc.title}</div>}

      <div className={styles.body}>
        {doc.type === 'letter' ? (
          <>
            <span className={`${styles.line} ${styles.short}`} />
            <span className={styles.line} />
            <span className={styles.line} />
            <span className={`${styles.line} ${styles.long}`} />
            <span className={`${styles.line} ${styles.half}`} />
          </>
        ) : (
          <table className={styles.table}>
            <tbody>
              {rows.map((cells) => (
                <tr key={cells[0]}>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <footer className={styles.footer}>
        <div className={styles.signature}>
          <span className={styles.signLine} />
          <span>{doc.signatory.name || 'Signatory name'}</span>
          {doc.signatory.title && <span className={styles.muted}>{doc.signatory.title}</span>}
        </div>
        {doc.footerText && <p className={styles.footerText}>{doc.footerText}</p>}
      </footer>
    </div>
  );
}
