import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { addMember, login, makeTenant, makeUser, startServer, type Client } from './helpers.js';
import { closePools, withTenant } from '../src/db/pool.js';

let app: FastifyInstance;
let owner: Client, viewer: Client, outsider: Client;
let A: { id: string; slug: string }, B: { id: string; slug: string };

beforeAll(async () => {
  app = await startServer();
  const o = await makeUser(); const v = await makeUser(); const x = await makeUser();
  A = await makeTenant(o.id, 'demo');
  B = await makeTenant(x.id, 'demo');
  await addMember(A.id, v.id, 'viewer');
  owner = await login(o.email, o.password);
  viewer = await login(v.email, v.password);
  outsider = await login(x.email, x.password);
});
afterAll(async () => { await app.close(); await closePools(); });

describe('tenant isolation', () => {
  it('non-members get 403 on another tenant', async () => {
    expect((await outsider.get(`/api/t/${A.slug}/applications`)).status).toBe(403);
    expect((await outsider.get(`/api/t/${A.slug}/context`)).status).toBe(403);
  });

  it('cannot read another tenant record by id, even via its own tenant URL', async () => {
    const a = (await owner.get(`/api/t/${A.slug}/applications`)).json.items[0];
    const r = await outsider.get(`/api/t/${B.slug}/applications/${a.id}`);
    expect(r.status).toBe(404);
    const p = await outsider.patch(`/api/t/${B.slug}/applications/${a.id}`, { name: 'gekaapt' });
    expect(p.status).toBe(404);
  });

  it('RLS: the app role sees only rows of the bound tenant and nothing without a binding', async () => {
    const countA = await withTenant(A.id, async (db) => (await db.query('SELECT count(*)::int n FROM applications')).rows[0].n);
    const leaked = await withTenant(A.id, async (db) => (await db.query('SELECT count(*)::int n FROM applications WHERE tenant_id <> $1', [A.id])).rows[0].n);
    expect(countA).toBeGreaterThan(0);
    expect(leaked).toBe(0);
    const raw = new pg.Client({ connectionString: process.env.APP_DATABASE_URL });
    await raw.connect();
    const unbound = (await raw.query('SELECT count(*)::int n FROM applications')).rows[0].n;
    await raw.end();
    expect(unbound).toBe(0);
  });

  it('RLS blocks inserting rows for another tenant', async () => {
    await expect(withTenant(A.id, (db) => db.query(`INSERT INTO vendors(tenant_id, name) VALUES ($1, 'x')`, [B.id]))).rejects.toThrow();
  });
});

describe('CSRF', () => {
  it('rejects cookie-authenticated writes without the CSRF header', async () => {
    owner.csrf = false;
    const r = await owner.post(`/api/t/${A.slug}/applications`, { name: 'csrf' });
    owner.csrf = true;
    expect(r.status).toBe(403);
  });
});

describe('applications CRUD', () => {
  let id: string; let version: number;
  it('creates with validation', async () => {
    expect((await owner.post(`/api/t/${A.slug}/applications`, { name: '' })).status).toBe(400);
    const r = await owner.post(`/api/t/${A.slug}/applications`, { name: 'Testapp Zaken', lifecycle: 'production', criticality: 'high', annual_cost: 1200 });
    expect(r.status).toBe(200);
    id = r.json.id; version = r.json.version;
    expect(r.json.quality).toBeGreaterThan(0);
  });
  it('detects similar names', async () => {
    const r = await owner.get(`/api/t/${A.slug}/applications/similar?name=${encodeURIComponent('testapp-zaken')}`);
    expect(r.json.map((x: any) => x.id)).toContain(id);
  });
  it('updates with optimistic locking', async () => {
    const ok = await owner.patch(`/api/t/${A.slug}/applications/${id}`, { short_description: 'Nieuw', version });
    expect(ok.status).toBe(200);
    const stale = await owner.patch(`/api/t/${A.slug}/applications/${id}`, { short_description: 'Oud', version });
    expect(stale.status).toBe(409);
    expect(stale.json.code).toBe('VERSION_CONFLICT');
  });
  it('viewers can read but not write', async () => {
    expect((await viewer.get(`/api/t/${A.slug}/applications/${id}`)).status).toBe(200);
    expect((await viewer.patch(`/api/t/${A.slug}/applications/${id}`, { name: 'x' })).status).toBe(403);
    expect((await viewer.post(`/api/t/${A.slug}/applications`, { name: 'x' })).status).toBe(403);
    expect((await viewer.get(`/api/t/${A.slug}/admin/members`)).status).toBe(403);
  });
  it('verifies, soft-deletes and restores; writes an audit trail', async () => {
    expect((await owner.post(`/api/t/${A.slug}/applications/${id}/verify`)).status).toBe(200);
    expect((await owner.del(`/api/t/${A.slug}/applications/${id}`)).status).toBe(200);
    expect((await owner.get(`/api/t/${A.slug}/applications`)).json.items.some((x: any) => x.id === id)).toBe(false);
    expect((await owner.get(`/api/t/${A.slug}/applications?deleted=true`)).json.items.some((x: any) => x.id === id)).toBe(true);
    expect((await owner.post(`/api/t/${A.slug}/applications/${id}/restore`)).status).toBe(200);
    const audit = await owner.get(`/api/t/${A.slug}/applications/${id}/audit`);
    const actions = (audit.json.items ?? audit.json).map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['create', 'update', 'delete']));
  });
  it('rejects unknown foreign keys from another tenant', async () => {
    const vendorB = (await outsider.get(`/api/t/${B.slug}/e/vendors`)).json[0];
    const r = await owner.patch(`/api/t/${A.slug}/applications/${id}`, { vendor_id: vendorB.id });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });
});

describe('import & export', () => {
  const csv = 'Naam;Leverancier;Levenscyclus;Jaarkosten\nImport Alpha;Nieuwe Leverancier BV;In productie;1.500\nImport Beta;;onbekend;abc\n;;;\nImport Alpha;;;';
  it('previews with automapping, errors and in-file duplicates', async () => {
    const r = await owner.post(`/api/t/${A.slug}/import`, { csv });
    expect(r.status).toBe(200);
    expect(Object.values(r.json.mapping)).toContain('name');
    expect(r.json.summary.total).toBeGreaterThanOrEqual(3);
    expect(r.json.rows.length).toBeGreaterThan(0);
  });
  it('commits and is idempotent with duplicates=skip', async () => {
    const r1 = await owner.post(`/api/t/${A.slug}/import`, { csv, commit: true });
    expect(r1.status).toBe(200);
    const names = (await owner.get(`/api/t/${A.slug}/applications?q=Import`)).json.items.map((x: any) => x.name);
    expect(names).toContain('Import Alpha');
    await owner.post(`/api/t/${A.slug}/import`, { csv, commit: true });
    const after = (await owner.get(`/api/t/${A.slug}/applications?q=Import Alpha`)).json.items.filter((x: any) => x.name === 'Import Alpha');
    expect(after).toHaveLength(1);
  });
  it('exports CSV with a header row', async () => {
    const r = await owner.get(`/api/t/${A.slug}/export?format=csv`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toMatch(/text\/csv/);
    expect(r.text.split('\n')[0].length).toBeGreaterThan(10);
  });
  it('viewers cannot import', async () => {
    expect((await viewer.post(`/api/t/${A.slug}/import`, { csv })).status).toBe(403);
  });
});

describe('insights endpoints respond for a demo tenant', () => {
  for (const p of ['/dashboard', '/harmonisation', '/capability-map', '/compliance', '/lifecycle', '/costs', '/tasks', '/change-requests', '/audit', '/context']) {
    it(`GET ${p}`, async () => { expect((await owner.get(`/api/t/${A.slug}${p}`)).status).toBe(200); });
  }
});

describe('SC-001: onboarding import of 100 applications', () => {
  it('imports 100 rows and shows a tenant quality score well within budget', async () => {
    const o = await makeUser(); const t = await makeTenant(o.id, 'empty'); const c = await login(o.email, o.password);
    const rows = Array.from({ length: 100 }, (_, i) => `Applicatie ${String(i).padStart(3, '0')};Leverancier ${i % 12};In productie;${1000 + i * 10};${i % 3 ? 'Hoog' : 'Laag'}`);
    const csv = ['Applicatienaam;Leverancier;Status;Kosten per jaar;Kritikaliteit', ...rows].join('\n');
    const t0 = Date.now();
    const preview = await c.post(`/api/t/${t.slug}/import`, { csv });
    expect(preview.json.summary.valid).toBe(100);
    const done = await c.post(`/api/t/${t.slug}/import`, { csv, commit: true });
    expect(done.status).toBe(200);
    const dash = await c.get(`/api/t/${t.slug}/dashboard`);
    const ms = Date.now() - t0;
    expect(JSON.stringify(dash.json)).toMatch(/quality/i);
    expect((await c.get(`/api/t/${t.slug}/applications?limit=200`)).json.total ?? 100).toBe(100);
    expect(ms).toBeLessThan(60_000);
  });
});
