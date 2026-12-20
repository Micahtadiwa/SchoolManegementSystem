// Runs once before all tests: applies the migrations to the TEST database.
// Tests delete every row in the tables they use, so this refuses to run unless
// TEST_DATABASE_URL is set and points at a different database from the app's.
import { execSync } from 'node:child_process';
import { appDatabaseUrls, testEnv } from '../vitest.config.js';

/** host (without Neon's "-pooler" suffix) + database name, so pooled and direct URLs compare equal. */
function databaseIdentity(value) {
  try {
    const url = new URL(value);
    return `${url.hostname.replace('-pooler.', '.')}${url.pathname}`.toLowerCase();
  } catch {
    return value;
  }
}

export default function setup() {
  if (!testEnv.DATABASE_URL) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Tests delete data, so they need their own database: ' +
        'create a separate Neon branch or database and put its connection strings in ' +
        'TEST_DATABASE_URL and TEST_DIRECT_URL in backend/.env.',
    );
  }

  const appDatabases = new Set(appDatabaseUrls.map(databaseIdentity));
  for (const url of [testEnv.DATABASE_URL, testEnv.DIRECT_URL]) {
    if (appDatabases.has(databaseIdentity(url))) {
      throw new Error('TEST_DATABASE_URL / TEST_DIRECT_URL point at the app database. Refusing to run tests against it.');
    }
  }

  // migrate deploy only applies pending migrations; it never drops data.
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, ...testEnv } });
}
