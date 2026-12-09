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

/** Serverless (Vercel + Neon): derive the RLS runtime connection from the owner URL when only APP_DB_PASSWORD is given. */
function deriveAppUrl(): string | undefined {
  if (env.APP_DATABASE_URL) return env.APP_DATABASE_URL;
  if (!env.APP_DB_PASSWORD || !env.DATABASE_URL) return undefined;
  const u = new URL(env.DATABASE_URL);
  u.username = 'regie_app';
  u.password = env.APP_DB_PASSWORD;
  return u.toString();
}
const vercelUrl = env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;

const appSecret = env.APP_SECRET ?? (isProd ? '' : 'dev-insecure-secret-change-me-0123456789');
if (isProd && appSecret.length < 32) throw new Error('APP_SECRET must be set (>= 32 chars) in production');

export const config = {
  isProd,
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '0.0.0.0',
  publicUrl: (env.PUBLIC_URL ?? vercelUrl ?? 'http://localhost:3000').replace(/\/$/, ''),
  /** Owner connection: migrations + auth/platform system tables. */
  databaseUrl: required('DATABASE_URL', 'postgres://regie:regie@localhost:5432/regie'),
  /** Restricted connection (NOBYPASSRLS) for tenant data. */
  appDatabaseUrl: deriveAppUrl() ?? required('APP_DATABASE_URL', 'postgres://regie_app:regie_app@localhost:5432/regie'),
  /** Connections per pool; keep low on serverless (many instances). */
  poolMax: Number(env.DB_POOL_MAX ?? (env.VERCEL ? 3 : 10)),
  appSecret,
  encKey: crypto.createHash('sha256').update('enc:' + appSecret).digest(),
  sessionIdleHours: 12,
  sessionAbsoluteDays: 7,
  cookieName: 'rp_session',
  logLevel: env.LOG_LEVEL ?? (isProd ? 'info' : 'warn'),
};
