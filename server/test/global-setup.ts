/** Fresh test database per run: drop, create, ensure the RLS app role, migrate. */
import pg from 'pg';

const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://regie:regie@localhost:5432/regie_test');
const dbName = url.pathname.slice(1);

export default async function setup() {
  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() });
  await admin.connect();
  await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [dbName]);
  await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'regie_app') THEN
      CREATE ROLE regie_app LOGIN PASSWORD 'regie_app' NOBYPASSRLS; END IF; END $$`);
  await admin.end();
  process.env.DATABASE_URL = url.toString();
  const { migrate } = await import('../src/db/migrate.js');
  await migrate(url.toString());
}
