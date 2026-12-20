import { useLocation } from 'react-router';
import { MODULES } from '@smc/shared';

const EXTRA_TITLES = { '/change-password': 'Change Password' };

/**
 * The module (from a shared module list) for the current URL, plus a page title.
 * Defaults to the school modules; the platform console passes PLATFORM_MODULES.
 */
export function useCurrentModule(modules = MODULES, extraTitles = EXTRA_TITLES) {
  const { pathname } = useLocation();
  const module =
    modules.find((m) => m.path === pathname) ??
    // Longest matching prefix, so /platform/schools/123 is "Schools", not "Dashboard".
    [...modules]
      .filter((m) => m.path !== '/' && pathname.startsWith(`${m.path}/`))
      .sort((a, b) => b.path.length - a.path.length)[0] ??
    null;
  return { module, title: module?.title ?? extraTitles[pathname] ?? 'Page not found' };
}
