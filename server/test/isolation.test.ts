/** SC-004: every RLS-protected table, both demo tenants populated → zero cross-tenant rows visible. SC-005: MCP answers the DPA question correctly. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { BASE, login, makeTenant, makeUser, startServer } from './helpers.js';
import { closePools, sys, withTenant } from '../src/db/pool.js';

let app: FastifyInstance;
let A: { id: string; slug: string }, B: { id: string; slug: string };
let tables: string[];

beforeAll(async () => {
  app = await startServer();
  const a = await makeUser(); const b = await makeUser();
  A = await makeTenant(a.id, 'demo'); B = await makeTenant(b.id, 'demo');
  tables = (await sys(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity ORDER BY 1`)).rows.map((r) => r.relname);
});
afterAll(async () => { await app.close(); await closePools(); });

describe('row-level security on every tenant table', () => {
  it('covers all tables that carry a tenant_id (except system tables handled by the owner role)', async () => {
    const withTenantCol = (await sys(`SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'tenant_id'`)).rows.map((r) => r.table_name);
    const system = new Set(['memberships', 'sso_providers', 'api_tokens', 'oauth_codes', 'oauth_tokens', 'invitations', 'sessions']);
    const missing = withTenantCol.filter((t) => !tables.includes(t) && !system.has(t));
    expect(missing).toEqual([]);
    expect(tables.length).toBeGreaterThanOrEqual(10);
  });

  it('as tenant A, no table exposes a single row of tenant B', async () => {
    for (const t of tables) {
      const hasTenant = (await sys(`SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = 'tenant_id'`, [t])).rowCount;
      if (!hasTenant) continue;
      const leaked = await withTenant(A.id, async (db) => (await db.query(`SELECT count(*)::int n FROM ${t} WHERE tenant_id <> $1`, [A.id])).rows[0].n);
      expect({ table: t, leaked }).toEqual({ table: t, leaked: 0 });
    }
  });

  it('the runtime role cannot bypass RLS or read secrets', async () => {
    const r = await sys(`SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'regie_app'`);
    expect(r.rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
    await expect(withTenant(A.id, (db) => db.query('SELECT password_hash FROM users LIMIT 1'))).rejects.toThrow(/permission denied/);
    await expect(withTenant(A.id, (db) => db.query('SELECT * FROM api_tokens LIMIT 1'))).rejects.toThrow(/permission denied/);
  });
});

describe('SC-005: AI clients answer compliance questions via MCP', () => {
  it('lists applications with personal data but no processing agreement, consistent with the UI', async () => {
    const o = (await sys(`SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = $1`, [A.id])).rows[0];
    void o;
    const owner = await makeUser(); await sys(`INSERT INTO memberships(tenant_id, user_id, role) VALUES ($1,$2,'admin')`, [A.id, owner.id]);
    const c = await login(owner.email, owner.password);
    const tok = (await c.post(`/api/t/${A.slug}/admin/tokens`, { name: 'ChatGPT', scopes: ['read'] })).json.token;
    const expected = await withTenant(A.id, async (db) => (await db.query(`SELECT name FROM applications WHERE deleted_at IS NULL
        AND personal_data IN ('regular', 'special') AND dpa_status IS DISTINCT FROM 'yes' AND hosting IS DISTINCT FROM 'on_premise' ORDER BY name`)).rows.map((r) => r.name));
    expect(expected.length).toBeGreaterThan(0);
    const m = new McpClient({ name: 'vitest', version: '1' });
    await m.connect(new StreamableHTTPClientTransport(new URL(BASE + '/mcp'), { requestInit: { headers: { authorization: `Bearer ${tok}` } } }));
    const r = await m.callTool({ name: 'compliance_report', arguments: { focus: 'issues' } });
    const out = JSON.parse((r as any).content[0].text);
    const flagged = out.issues.filter((i: any) => i.type === 'dpa_missing').map((i: any) => i.application.name).sort();
    expect(flagged).toEqual([...expected].sort());
    await m.close();
  });
});
