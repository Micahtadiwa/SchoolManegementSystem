// Small zod building blocks shared by the module schemas (students, staff).
import { z } from 'zod';

export const blankToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);
/** Optional text: '' becomes null. */
export const optionalText = (max) => z.preprocess(blankToNull, z.string().trim().max(max).nullable()).optional().default(null);
export const requiredText = (label, max) => z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);
export const optionalEmail = z.preprocess(
  blankToNull,
  z.string().trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' })).nullable(),
).optional().default(null);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A required "YYYY-MM-DD" date. */
export const isoDate = (label) =>
  z
    .string({ error: `${label} is required` })
    .regex(ISO_DATE, `Enter ${label.toLowerCase()} as a date`)
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), `Enter a real date`);
/** An optional "YYYY-MM-DD" date: '' becomes null. */
export const optionalIsoDate = (label) => z.preprocess(blankToNull, isoDate(label).nullable()).optional().default(null);
export const isoToday = () => new Date().toISOString().slice(0, 10);
/** A database id in a URL or body. */
export const idField = z.string().trim().min(1).max(30);
