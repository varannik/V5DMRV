import { Pool } from 'pg';
import 'dotenv/config';

function resolveConnectionString() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const { DB_HOST, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
  if (DB_HOST && DB_USER && DB_PASSWORD) {
    const dbName = DB_NAME || 'minrv';
    const password = encodeURIComponent(DB_PASSWORD);
    // no-verify: encrypt in transit but skip CA chain verification. Aurora uses the
    // Amazon RDS CA which is not in the OS/Node trust store, so 'require' throws
    // "unable to get local issuer certificate". Mirrors ssl.rejectUnauthorized=false below.
    return `postgresql://${DB_USER}:${password}@${DB_HOST}:5432/${dbName}?sslmode=no-verify`;
  }
  return undefined;
}

const connectionString = resolveConnectionString();

// Aurora requires TLS but presents the Amazon RDS CA, which is not in the Node
// trust store — hence rejectUnauthorized:false. A local Postgres is typically
// built without SSL support and rejects the handshake outright.
function resolveSsl(target) {
  if (!target) return { rejectUnauthorized: false };
  try {
    const { hostname } = new URL(target);
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    return isLocal ? false : { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

const pgPool = new Pool({
  connectionString,
  max: 20, // Maximum number of clients in the pool
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 5000, // Return an error after 5 seconds if connection could not be established
  ssl: resolveSsl(connectionString),
});

// Handle pool errors
pgPool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
  process.exit(-1);
});

export default pgPool;