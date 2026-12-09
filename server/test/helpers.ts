import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { sys } from '../src/db/pool.js';
import { hashPassword, totp } from '../src/lib/crypto.js';
import { createTenant } from '../src/domain/tenants.js';

export const PORT = 3999;
export const BASE = `http://localhost:${PORT}`;

export async function startServer(opts: { rateLimit?: boolean } = {}): Promise<FastifyInstance> {
  const app = await buildApp({ logger: false, rateLimit: opts.rateLimit ?? false });
  await app.listen({ port: PORT, host: '127.0.0.1' });
  return app;
}

/** Minimal fetch client with a cookie jar (one browser session). */
export class Client {
  cookies = new Map<string, string>();
  csrf = true;
  constructor(public bearer?: string) {}
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { ...headers };
    if (this.cookies.size) h.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (this.csrf && !this.bearer) h['x-regie-csrf'] = '1';
    if (this.bearer) h.authorization = `Bearer ${this.bearer}`;
    let payload: any;
    if (body !== undefined) {
      if (typeof body === 'string') payload = body;
      else { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
    }
    const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i); const v = kv.slice(i + 1);
      if (!v || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(k); else this.cookies.set(k, v);
    }
    const text = await res.text();
    let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  get = (p: string) => this.req('GET', p);
  post = (p: string, b: unknown = {}) => this.req('POST', p, b);
  patch = (p: string, b: unknown) => this.req('PATCH', p, b);
  del = (p: string) => this.req('DELETE', p);
}

let n = 0;
export const uniq = (p = 'x') => `${p}-${Date.now().toString(36)}-${(n++).toString(36)}`;

export async function makeUser(opts: { email?: string; password?: string; name?: string; platformAdmin?: boolean } = {}) {
  const email = opts.email ?? `${uniq('user')}@test.local`;
  const password = opts.password ?? 'Testwachtwoord-123';
  const u = (await sys(`INSERT INTO users(email, name, password_hash, is_platform_admin) VALUES ($1,$2,$3,$4) RETURNING id`,
    [email, opts.name ?? 'Test Gebruiker', await hashPassword(password), opts.platformAdmin ?? false])).rows[0];
  return { id: u.id as string, email, password };
}

export async function makeTenant(ownerId: string, template: 'empty' | 'demo' | 'generic' | 'gemma' = 'empty') {
  const slug = uniq('org');
  const t = await createTenant({ name: `Org ${slug}`, slug, ownerId, template });
  return { id: t.id as string, slug: t.slug as string };
}

export async function addMember(tenantId: string, userId: string, role: 'owner' | 'admin' | 'editor' | 'viewer') {
  await sys('INSERT INTO memberships(tenant_id, user_id, role) VALUES ($1,$2,$3)', [tenantId, userId, role]);
}

export async function login(email: string, password: string) {
  const c = new Client();
  const r = await c.post('/api/auth/login', { email, password });
  if (r.status !== 200) throw new Error(`login failed ${r.status} ${r.text}`);
  return c;
}

export { totp };
