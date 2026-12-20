import { GUARDIAN_RELATIONSHIPS } from '@smc/shared';

/** Relationship choices; an older stored value (e.g. "Grandmother") stays selectable. */
export function relationshipOptions(current) {
  const list = current && !GUARDIAN_RELATIONSHIPS.includes(current) ? [current, ...GUARDIAN_RELATIONSHIPS] : GUARDIAN_RELATIONSHIPS;
  return list.map((r) => ({ value: r, label: r }));
}
