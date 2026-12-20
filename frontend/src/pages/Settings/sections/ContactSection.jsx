import { Globe, Mail } from 'lucide-react';
import { SOCIAL_NETWORKS } from '@smc/shared';
import Card from '../../../components/common/Card.jsx';
import Input from '../../../components/common/Input.jsx';
import s from './sections.module.css';

/** Address, phones, email, website, WhatsApp and social media links. */
export default function ContactSection({ field }) {
  return (
    <div className={s.section}>
      <Card title="Contact details" subtitle="How parents and visitors reach the school. Also printed on documents." icon={Mail}>
        <div className={s.stack}>
          <Input label="Physical address" as="textarea" rows={3} maxLength={500} {...field('address')} />
          <div className={s.grid2}>
            <Input label="Telephone number" type="tel" maxLength={50} {...field('phone')} />
            <Input label="Alternative telephone" type="tel" maxLength={50} {...field('contact.altPhone')} />
          </div>
          <div className={s.grid2}>
            <Input label="Email address" type="email" {...field('email')} />
            <Input label="WhatsApp number" type="tel" maxLength={30} placeholder="+263 …" {...field('contact.whatsapp')} />
          </div>
          <Input label="Website" type="url" placeholder="https://www.yourschool.ac.zw" {...field('contact.website')} />
        </div>
      </Card>

      <Card title="Social media" subtitle="Full links to your school's pages. Leave empty to hide." icon={Globe}>
        <div className={s.grid2}>
          {SOCIAL_NETWORKS.map((n) => (
            <Input key={n.key} label={n.label} type="url" placeholder={n.placeholder} {...field(`contact.social.${n.key}`)} />
          ))}
        </div>
      </Card>
    </div>
  );
}
