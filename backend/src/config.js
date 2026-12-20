import 'dotenv/config';
import { z } from 'zod';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * A PostgreSQL connection string. Remote databases (Neon) must use SSL, which
 * Neon's connection strings turn on with sslmode=require. Error messages never
 * include the URL itself, since it contains the password.
 */
const postgresUrl = (name) =>
  z
    .string({ error: `${name} is required` })
    .trim()
    .min(1, `${name} is required (copy it from the Neon dashboard)`)
    .superRefine((value, ctx) => {
      if (!value) return; // already reported by min(1)
      let url;
      try {
        url = new URL(value);
      } catch {
        ctx.addIssue({ code: 'custom', message: `${name} is not a valid connection string` });
        return;
      }
      if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
        ctx.addIssue({ code: 'custom', message: `${name} must start with postgresql://` });
        return;
      }
      const sslmode = url.searchParams.get('sslmode');
      if (!LOCAL_HOSTS.has(url.hostname) && !['require', 'verify-ca', 'verify-full'].includes(sslmode)) {
        ctx.addIssue({ code: 'custom', message: `${name} must include sslmode=require` });
      }
    });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: postgresUrl('DATABASE_URL'),
  DIRECT_URL: postgresUrl('DIRECT_URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  console.error('Copy backend/.env.example to backend/.env and fill it in.');
  process.exit(1);
}

const env = parsed.data;

export const config = Object.freeze({
  env: env.NODE_ENV,
  isProd: env.NODE_ENV === 'production',
  port: env.PORT,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  corsOrigins: env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
  bcryptRounds: env.BCRYPT_ROUNDS,
});
