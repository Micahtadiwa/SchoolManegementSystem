import { ZodError } from 'zod';
import { flattenZodError } from '@smc/shared';
import { HttpError } from '../lib/errors.js';
import { config } from '../config.js';
import { isDatabaseUnavailable } from '../db.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  // name check too, in case two copies of zod end up installed
  if (err instanceof ZodError || err?.name === 'ZodError') {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid', details: flattenZodError(err) },
    });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }

  // body-parser errors (bad JSON, body too large)
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } });
  }

  // Unique constraint (e.g. a school code or admission number already in use).
  if (err?.code === 'P2002') {
    const target = err.meta?.target;
    const fields = Array.isArray(target) ? target.filter((f) => f !== 'schoolId') : [];
    return res.status(409).json({
      error: {
        code: 'ALREADY_EXISTS',
        message: fields.length ? `That ${fields.join(', ')} is already in use` : 'That record already exists',
        details: { fields },
      },
    });
  }

  // Foreign key violation: a linked record doesn't exist IN THIS SCHOOL (compound
  // schoolId keys reject links to another school's rows the same way).
  if (err?.code === 'P2003') {
    return res.status(400).json({
      error: { code: 'INVALID_REFERENCE', message: 'A linked record does not exist in this school' },
    });
  }

  // Database unreachable: 503, with no details (Prisma messages name the database host).
  if (isDatabaseUnavailable(err)) {
    if (config.env !== 'test') console.error(`Database unavailable (${err.errorCode ?? err.code ?? err.name})`);
    return res.status(503).json({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is not available right now. Please try again shortly.' },
    });
  }

  if (config.env !== 'test') console.error(err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on the server',
      ...(config.isProd ? {} : { details: String(err?.stack ?? err) }),
    },
  });
}
