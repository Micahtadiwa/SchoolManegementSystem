import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { defineConfig } from 'vitest/config';

// Tests wipe the tables they use, so they run against a SEPARATE PostgreSQL
// database, never the app's. Set TEST_DATABASE_URL (pooled) and TEST_DIRECT_URL
// in backend/.env, e.g. pointing at a Neon branch made just for tests.
function readDotEnv() {
  try {
    return parse(readFileSync(new URL('./.env', import.meta.url)));
  } catch {
    return {};
  }
}

const fileEnv = readDotEnv();
const pick = (name) => process.env[name] ?? fileEnv[name] ?? '';

/** The app's own database URLs: tests must never touch these. */
export const appDatabaseUrls = [pick('DATABASE_URL'), pick('DIRECT_URL')].filter(Boolean);

export const testEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: pick('TEST_DATABASE_URL'),
  DIRECT_URL: pick('TEST_DIRECT_URL') || pick('TEST_DATABASE_URL'),
  JWT_SECRET: 'test-secret-test-secret-test-secret-123456',
  JWT_EXPIRES_IN: '1h',
  BCRYPT_ROUNDS: '4',
  CORS_ORIGIN: 'http://localhost:5173',
  // Many failed sign-ins in one run would trip the sign-in throttle.
  LOGIN_THROTTLE: 'off',
};

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    environment: 'node',
    env: testEnv,
    globalSetup: ['./test/globalSetup.js'],
    // All test files share one database, so run them one after another.
    fileParallelism: false,
    // Neon can take a few seconds to wake an idle database.
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
