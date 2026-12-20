import { ImageIcon, LogIn } from 'lucide-react';
import { BRANDING_IMAGES } from '@smc/shared';
import Card from '../../../components/common/Card.jsx';
import ColorInput from '../../../components/common/ColorInput.jsx';
import ImageUpload from '../../../components/common/ImageUpload.jsx';
import Input from '../../../components/common/Input.jsx';
import Switch from '../../../components/common/Switch.jsx';
import s from './sections.module.css';

const img = (key) => BRANDING_IMAGES.find((i) => i.key === key);

/** What people see on the sign-in page once they type the school's code. */
export default function LoginPageSection({ form, field, update, errors, image, setImage, schoolCode }) {
  const lp = form.loginPage;
  return (
    <div className={s.section}>
      <Card
        title="Sign-in text"
        subtitle={schoolCode ? `Shown when someone types your school code, ${schoolCode.toUpperCase()}, on the sign-in page` : 'Shown on the sign-in page'}
        icon={LogIn}
      >
        <div className={s.stack}>
          <Input label="School name on the sign-in page" maxLength={150} placeholder={form.name} hint="Leave empty to use the school name." {...field('loginPage.displayName')} />
          <Input label="Welcome message" maxLength={120} placeholder="Welcome back" {...field('loginPage.welcomeMessage')} />
          <Input
            label="Sign-in description"
            as="textarea"
            rows={2}
            maxLength={300}
            placeholder="Sign in to continue to your school workspace."
            {...field('loginPage.description')}
          />
          <Switch label="Show the school motto" hint="Under the headline on the left of the sign-in page" checked={lp.showMotto} onChange={(v) => update('loginPage.showMotto', v)} />
        </div>
      </Card>

      <Card title="Sign-in logo and background" subtitle="The left-hand panel of the sign-in page" icon={ImageIcon}>
        <div className={s.stack}>
          <div className={s.grid2}>
            <ImageUpload
              label="Sign-in page logo"
              hint="Leave empty to use the school logo."
              value={image('loginLogo')}
              onChange={(v) => setImage('loginLogo', v)}
              error={errors['images.loginLogo']}
              maxPx={img('loginLogo').maxPx}
              maxBytes={img('loginLogo').maxBytes}
            />
            <ColorInput
              label="Background colour"
              hint="Leave on default to use your theme's panel colour."
              allowEmpty
              emptyLabel="Theme default"
              value={lp.backgroundColor}
              onChange={(v) => update('loginPage.backgroundColor', v)}
              error={errors['loginPage.backgroundColor']}
            />
          </div>
          <ImageUpload
            label="Background image"
            hint="A wide photo of your school works well. It is darkened slightly so the text stays readable."
            value={image('loginBackground')}
            onChange={(v) => setImage('loginBackground', v)}
            error={errors['images.loginBackground']}
            maxPx={img('loginBackground').maxPx}
            maxBytes={img('loginBackground').maxBytes}
            shape="wide"
            photo
          />
        </div>
      </Card>
    </div>
  );
}
