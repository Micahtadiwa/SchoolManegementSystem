// System roles offered for a staff member's sign-in account: the roles of their
// employee type first (STAFF_ROLES_BY_TYPE), the rest under "Other roles" (a
// deputy principal who also teaches, say). Only roles the signed-in user may
// give (canGrantRole: senior roles are for administrators and principals).
import { ROLE_DESCRIPTIONS, ROLE_LABELS, STAFF_ACCOUNT_ROLES, STAFF_ROLES_BY_TYPE, canGrantRole } from '@smc/shared';

export function staffRoleOptions(staffType, actorRole, current = null) {
  const mine = STAFF_ROLES_BY_TYPE[staffType] ?? [];
  const others = STAFF_ACCOUNT_ROLES.filter((r) => !mine.includes(r));
  const allowed = (r) => r === current || canGrantRole(actorRole, r);
  return [
    ...mine.filter(allowed).map((r) => ({ value: r, label: ROLE_LABELS[r] })),
    ...others.filter(allowed).map((r) => ({ value: r, label: ROLE_LABELS[r], group: 'Other roles' })),
  ];
}

export const roleHelp = (role) => ROLE_DESCRIPTIONS[role];
