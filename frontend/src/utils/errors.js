import { SCHOOL_ACCESS_CODES } from '@smc/shared';

const ACCESS_CODES = new Set(Object.values(SCHOOL_ACCESS_CODES));

/**
 * Turns an API validation error into { field: 'first message' }.
 * The API sends zod errors as { error: { details: { fieldErrors: { field: [msg, ...] } } } }.
 * Conflicts (409 ALREADY_EXISTS) may name fields as details.fields: ['code'].
 * Nested fields come as details.paths: { 'appearance.primary': 'msg' }.
 */
export function fieldErrorsFrom(err) {
  const fe = err?.details?.fieldErrors ?? {};
  const out = Object.fromEntries(
    Object.entries(fe).map(([field, msgs]) => [field, Array.isArray(msgs) ? msgs[0] : String(msgs)]),
  );
  for (const field of err?.details?.fields ?? []) out[field] ??= err.message;
  // Nested fields, e.g. 'appearance.primary' (details.paths).
  for (const [path, msg] of Object.entries(err?.details?.paths ?? {})) out[path] ??= msg;
  return out;
}

/**
 * true for the 403 the API returns when the user's SCHOOL can't be used right
 * now (pending approval, suspended, subscription expired …). It is not a
 * sign-out: show the message instead.
 */
export function isSchoolAccessError(err) {
  return err?.status === 403 && ACCESS_CODES.has(err.code);
}
