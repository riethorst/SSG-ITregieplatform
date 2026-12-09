/**
 * Deploy-time database setup (used by the Vercel build, where the database is only reachable from the build):
 * 1. ensure the runtime role regie_app exists (NOBYPASSRLS) with APP_DB_PASSWORD,
 * 2. run migrations over a direct (unpooled) connection,
 * 3. optionally seed a platform admin + demo tenant when SEED_PASSWORD is set.
 * Usage: node server/dist/db/setup.js
 */
import pg from 'pg';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from './migrate.js';

const ownerUrl = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!ownerUrl) { console.log('setup: no DATABASE_URL, skipping database setup'); process.exit(0); }
const appPassword = process.env.APP_DB_PASSWORD;

if (appPassword) {
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    const exists = (await c.query(`SELECT 1 FROM pg_roles WHERE rolname = 'regie_app'`)).rowCount;
    const pw = `'${appPassword.replace(/'/g, "''")}'`;
    await c.query(exists ? `ALTER ROLE regie_app WITH LOGIN NOBYPASSRLS PASSWORD ${pw}` : `CREATE ROLE regie_app WITH LOGIN NOBYPASSRLS PASSWORD ${pw}`);
    const db = (await c.query('SELECT current_database() AS d')).rows[0].d;
    await c.query(`GRANT CONNECT ON DATABASE "${db}" TO regie_app`);
    console.log(`setup: role regie_app ${exists ? 'updated' : 'created'}`);
  } finally { await c.end(); }
}

await migrate(ownerUrl);
console.log('setup: migrations up to date');

if (process.env.SEED_PASSWORD) {
  const seed = path.join(path.dirname(fileURLToPath(import.meta.url)), 'seed.js');
  const r = spawnSync(process.execPath, [seed], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
