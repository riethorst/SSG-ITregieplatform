import pg from 'pg';
import { config } from '../config.js';

pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v))); // numeric -> number
pg.types.setTypeParser(1082, (v) => v); // date stays 'YYYY-MM-DD'
pg.types.setTypeParser(20, (v) => Number(v)); // bigint -> number (counts)

export let sysPool = new pg.Pool({ connectionString: config.databaseUrl, max: config.poolMax });
export let appPool = new pg.Pool({ connectionString: config.appDatabaseUrl, max: config.poolMax * 2 });

export function configurePools(sysUrl: string, appUrl: string) {
  sysPool = new pg.Pool({ connectionString: sysUrl, max: 10 });
  appPool = new pg.Pool({ connectionString: appUrl, max: 20 });
}

export type Db = pg.PoolClient;

/** System queries (auth/platform tables). Never use for tenant business data. */
export async function sys<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) {
  return sysPool.query<T>(text, params);
}

/**
 * Run fn inside a transaction bound to a tenant. RLS policies read app.tenant_id, so every
 * statement inside can only see/modify rows of this tenant.
 */
export async function withTenant<T>(tenantId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function closePools() {
  await Promise.allSettled([sysPool.end(), appPool.end()]);
}
