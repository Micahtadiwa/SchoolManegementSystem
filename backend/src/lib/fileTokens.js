// Short-lived signed links for private files (student photos and documents).
// An <img> or a download link can't send the Authorization header, so the
// API hands out URLs carrying a token that names exactly one file of one
// school. Tokens expire at the end of the next hour; within an hour the same
// file gets the same URL, so browsers can cache it.
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

const AUDIENCE = 'file';
const HOUR = 3600;

/** Token for one file: `file` is e.g. "photo:<studentId>" or "doc:<documentId>". */
export function signFileToken(schoolId, file) {
  const exp = (Math.floor(Date.now() / 1000 / HOUR) + 2) * HOUR;
  return jwt.sign({ sid: schoolId, f: file, exp }, config.jwtSecret, { audience: AUDIENCE, algorithm: 'HS256', noTimestamp: true });
}

/** The school id the token was issued for, or null if it's invalid, expired or for another file. */
export function verifyFileToken(token, file) {
  if (typeof token !== 'string' || !token) return null;
  try {
    const p = jwt.verify(token, config.jwtSecret, { audience: AUDIENCE, algorithms: ['HS256'] });
    return p.f === file && typeof p.sid === 'string' ? p.sid : null;
  } catch {
    return null;
  }
}
