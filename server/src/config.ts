import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load .env (repo root or server/) when present. Variables already set in the environment take precedence.
if (!process.env.VITEST) {
  for (const f of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '..', '.env')]) {
    if (existsSync(f)) { process.loadEnvFile(f); break; }
  }
}

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function required(name: string, fallback?: string): string {
  const v = env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing env ${name}`);
  return v;
}

const appSecret = env.APP_SECRET ?? (isProd ? '' : 'dev-insecure-secret-change-me-0123456789');
if (isProd && appSecret.length < 32) throw new Error('APP_SECRET must be set (>= 32 chars) in production');

export const config = {
  isProd,
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '0.0.0.0',
  publicUrl: (env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  /** Owner connection: migrations + auth/platform system tables. */
  databaseUrl: required('DATABASE_URL', 'postgres://regie:regie@localhost:5432/regie'),
  /** Restricted connection (NOBYPASSRLS) for tenant data. */
  appDatabaseUrl: required('APP_DATABASE_URL', 'postgres://regie_app:regie_app@localhost:5432/regie'),
  appSecret,
  encKey: crypto.createHash('sha256').update('enc:' + appSecret).digest(),
  sessionIdleHours: 12,
  sessionAbsoluteDays: 7,
  cookieName: 'rp_session',
  logLevel: env.LOG_LEVEL ?? (isProd ? 'info' : 'warn'),
};
