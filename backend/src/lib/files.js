// Decoding uploaded files (base64 data URLs, already checked by zod) and
// checking that their bytes really are the type they claim to be.
import { HttpError } from './errors.js';

const SIGNATURES = {
  'image/png': (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  'application/pdf': (b) => b.length > 5 && b.toString('ascii', 0, 5) === '%PDF-',
};

/**
 * data URL -> { mimeType, data, byteSize }. Throws a 400 validation error
 * (reported on `path`) when the bytes don't match the claimed type.
 */
export function decodeDataUrl(dataUrl, path) {
  const mimeType = dataUrl.slice(5, dataUrl.indexOf(';'));
  const data = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  if (!SIGNATURES[mimeType]?.(data)) {
    const message = 'The file is damaged or not the type it claims to be';
    throw new HttpError(400, 'VALIDATION_ERROR', 'Some fields are invalid', {
      fieldErrors: { [path.split('.')[0]]: [message] },
      paths: { [path]: message },
    });
  }
  return { mimeType, data, byteSize: data.length };
}
