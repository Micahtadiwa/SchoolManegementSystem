import { Building2, ImageIcon } from 'lucide-react';
import { BRANDING_IMAGES, COMMON_CURRENCIES } from '@smc/shared';
import { formatMoney } from '../../../utils/format.js';
import Card from '../../../components/common/Card.jsx';
import ImageUpload from '../../../components/common/ImageUpload.jsx';
import Input from '../../../components/common/Input.jsx';
import s from './sections.module.css';

const img = (key) => BRANDING_IMAGES.find((i) => i.key === key);

function currencyHint(code) {
  if (!/^[A-Za-z]{3}$/.test(code ?? '')) return '3-letter code, e.g. USD';
  return `Amounts will look like ${formatMoney(123456, code.toUpperCase())}`;
}

/** Name, motto, description, registration number, head, currency, logo and favicon. */
export default function IdentitySection({ form, field, errors, image, setImage, schoolCode }) {
  return (
    <div className={s.section}>
      <Card title="School profile" subtitle="How your school is named and introduced" icon={Building2}>
        <div className={s.stack}>
          {schoolCode && (
            <div className={s.codeBox}>
              <span className={s.codeLabel}>School code</span>
              <code className={s.code}>{schoolCode.toUpperCase()}</code>
              <span className={s.hint}>
                Assigned by the platform and can't be changed. Everyone at your school types it on the sign-in page, with their email and
                password, so they reach your school. It identifies the school; it is not a password.
              </span>
            </div>
          )}
          <Input label="School name" required maxLength={150} {...field('name')} />
          <div className={s.grid2}>
            <Input label="School motto" maxLength={200} {...field('motto')} />
            <Input label="Registration number" maxLength={50} hint="Your ministry or government registration number" {...field('registrationNumber')} />
          </div>
          <Input
            label="School description"
            as="textarea"
            rows={3}
            maxLength={1000}
            hint="A short introduction. Shown on your sign-in page."
            {...field('description')}
          />
          <div className={s.grid2}>
            <Input label="Head teacher's name" maxLength={150} hint="Head teacher or principal" {...field('headName')} />
            <div>
              <Input label="Currency" required list="currency-options" maxLength={3} className={s.currency} hint={currencyHint(form.currency)} {...field('currency')} />
              <datalist id="currency-options">
                {COMMON_CURRENCIES.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
          </div>
        </div>
      </Card>

      <Card title="Logo and favicon" subtitle="Shown in the sidebar, top bar, sign-in page, browser tab and documents" icon={ImageIcon}>
        <div className={s.stack}>
          <div className={s.grid2}>
            <ImageUpload
              label="School logo"
              hint="A square PNG with a transparent background works best."
              value={image('logo')}
              onChange={(v) => setImage('logo', v)}
              error={errors['images.logo']}
              maxPx={img('logo').maxPx}
              maxBytes={img('logo').maxBytes}
            />
            <ImageUpload
              label="Favicon"
              hint="The small icon in the browser tab. Shrunk to 64×64."
              value={image('favicon')}
              onChange={(v) => setImage('favicon', v)}
              error={errors['images.favicon']}
              maxPx={img('favicon').maxPx}
              maxBytes={img('favicon').maxBytes}
              square
            />
          </div>
          <Input
            label="Logo link (optional)"
            type="url"
            placeholder="https://…/logo.png"
            hint="Used only when no logo is uploaded."
            {...field('logoUrl')}
          />
        </div>
      </Card>
    </div>
  );
}
