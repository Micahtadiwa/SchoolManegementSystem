import { getPlatformModule } from '@smc/shared';
import ModulePlaceholder from '../../components/common/ModulePlaceholder.jsx';

// The API has no platform-settings endpoint yet, so this page can't save
// anything. When the endpoint exists, build the form here (super admin only).
const PLANNED = [
  'Platform name, logo and brand colours shown on sign-in and registration pages',
  'Platform contact email, phone and support details',
  'Whether new schools can self-register',
  'Default currency and grace period for subscription renewals',
];

export default function PlatformSettingsPage() {
  return (
    <ModulePlaceholder
      module={getPlatformModule('platform-settings')}
      homePath="/platform"
      planned={PLANNED}
      note="Platform settings need an API endpoint that doesn't exist yet. Until then, plans and prices are managed under Subscriptions."
    />
  );
}
