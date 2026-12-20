import { PrismaClient } from '@prisma/client';

/**
 * Prisma error codes that mean "the database can't be reached right now"
 * (Neon unreachable, still waking from idle, or the connection pool timed out).
 * https://www.prisma.io/docs/orm/reference/error-reference
 */
const UNAVAILABLE_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);

export function isDatabaseUnavailable(err) {
  if (!err) return false;
  if (err.name === 'PrismaClientInitializationError') return true;
  return UNAVAILABLE_CODES.has(err.code) || UNAVAILABLE_CODES.has(err.errorCode);
}

// ---------------------------------------------------------------------------
// Tolerating a slow or unsteady connection to Neon.
//
// Every query is a round trip to the database's region, and opening a new
// connection takes several (TCP + TLS + login). On a high-latency link those
// add up, and Prisma's defaults (10 s to get a pooled connection, 5 s for a
// whole interactive transaction) turn "slow" into errors. These values give
// slow moments room without hiding a database that is really down.
// ---------------------------------------------------------------------------

/** Seconds to wait for a free pooled connection / to open one. Used only if the URL doesn't set them. */
const URL_DEFAULTS = { pool_timeout: '30', connect_timeout: '30' };

/** Interactive transactions ($transaction(async (tx) => ...)): wait for a connection, then run to completion. */
const TRANSACTION_OPTIONS = { maxWait: 20_000, timeout: 30_000 };

/** Short waits before retrying a query that failed only because the connection did. */
const RETRY_DELAYS_MS = [400, 1500];

/** Safe to retry whatever the query was: it never reached the database. */
const NOT_SENT_CODES = new Set(['P1001', 'P2024']);
/** The connection dropped mid-query: only reads are retried (a write may have happened). */
const DROPPED_CODES = new Set(['P1017']);
const READ_OPERATIONS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany',
  'count', 'aggregate', 'groupBy', '$queryRaw',
]);

/** DATABASE_URL with the timeout defaults added. Never logged: it contains the password. */
function datasourceUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined; // config.js reports the missing variable
  try {
    const url = new URL(raw);
    for (const [key, value] of Object.entries(URL_DEFAULTS)) {
      if (!url.searchParams.has(key)) url.searchParams.set(key, value);
    }
    return url.toString();
  } catch {
    return raw; // config.js reports the invalid URL
  }
}

function isRetryable(err, operation) {
  const code = err?.code ?? err?.errorCode;
  if (NOT_SENT_CODES.has(code)) return true;
  return DROPPED_CODES.has(code) && READ_OPERATIONS.has(operation);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const baseClient = new PrismaClient({
  datasourceUrl: datasourceUrl(),
  transactionOptions: TRANSACTION_OPTIONS,
});

/** The one Prisma client for the whole API. Import it from here; never create another. */
export const prisma = baseClient.$extends({
  name: 'retry-on-connection-errors',
  query: {
    async $allOperations({ operation, args, query }) {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await query(args);
        } catch (err) {
          if (attempt >= RETRY_DELAYS_MS.length || !isRetryable(err, operation)) throw err;
          await sleep(RETRY_DELAYS_MS[attempt]);
        }
      }
    },
  },
});

/**
 * Opens the connection at startup so a bad DATABASE_URL shows up straight away.
 * Returns false instead of throwing: Prisma reconnects on the next query, so the
 * API keeps running and /api/health reports the database as unavailable.
 * Logs only the Prisma error code, never the connection string.
 */
export async function connectDatabase() {
  try {
    await prisma.$connect();
    return true;
  } catch (err) {
    const code = err?.errorCode ?? err?.code ?? 'unknown';
    console.error(`Could not connect to the database (Prisma error ${code}). Check DATABASE_URL in backend/.env.`);
    return false;
  }
}
