import { FileText, PenLine } from 'lucide-react';
import { DOCUMENT_TYPES } from '@smc/shared';
import Card from '../../../components/common/Card.jsx';
import Input from '../../../components/common/Input.jsx';
import Switch from '../../../components/common/Switch.jsx';
import Tabs from '../../../components/common/Tabs.jsx';
import s from './sections.module.css';

/**
 * How the school's logo, name and colours appear on printed documents.
 * Report cards, receipts and the rest read these through
 * getDocumentBranding() (packages/shared) when their modules are built.
 */
export default function DocumentsSection({ form, field, update, docType, setDocType }) {
  const base = `documents.types.${docType}`;
  const opts = form.documents.types[docType];
  const meta = DOCUMENT_TYPES.find((d) => d.key === docType);

  return (
    <div className={s.section}>
      <Card title="Signatory" subtitle="Printed at the bottom of official documents" icon={PenLine}>
        <div className={s.grid2}>
          <Input label="Name" maxLength={150} placeholder={form.headName || 'e.g. Mrs J. Moyo'} {...field('documents.signatoryName')} />
          <Input label="Title" maxLength={100} placeholder="e.g. Head Teacher" {...field('documents.signatoryTitle')} />
        </div>
      </Card>

      <Card title="Document branding" subtitle="Choose a document, then what appears on it" icon={FileText}>
        <div className={s.stack}>
          <Tabs
            label="Document type"
            idPrefix="doc"
            tabs={DOCUMENT_TYPES.map((d) => ({ key: d.key, label: d.label }))}
            value={docType}
            onChange={setDocType}
          />
          <div className={s.switches} role="tabpanel" id={`doc-${docType}-panel`} aria-labelledby={`doc-${docType}`}>
            <Switch label="School logo" checked={opts.showLogo} onChange={(v) => update(`${base}.showLogo`, v)} />
            <Switch label="School motto" checked={opts.showMotto} onChange={(v) => update(`${base}.showMotto`, v)} />
            <Switch label="Contact details" hint="Address, phone, email and website" checked={opts.showContacts} onChange={(v) => update(`${base}.showContacts`, v)} />
            <Switch label="Brand colours" hint="Off prints in black only" checked={opts.useBrandColours} onChange={(v) => update(`${base}.useBrandColours`, v)} />
          </div>
          <div className={s.grid2}>
            <Input label="Heading" maxLength={100} placeholder={meta?.title || 'e.g. Notice to parents'} {...field(`${base}.headerTitle`)} />
            <Input label="Footer text" maxLength={300} placeholder="e.g. Thank you for your payment." {...field(`${base}.footerText`)} />
          </div>
          <p className={s.note}>These settings are saved now and will be used when the Report Cards, Fees, Examinations and other modules print documents.</p>
        </div>
      </Card>
    </div>
  );
}
