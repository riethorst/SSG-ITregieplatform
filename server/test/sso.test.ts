/**
 * SSO per tenant against a real OIDC provider (oidc-provider, dev interactions) and SAML config validation.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import http from 'node:http';
import crypto from 'node:crypto';
import Provider from 'oidc-provider';
import { BASE, Client, login, makeTenant, makeUser, startServer, uniq } from './helpers.js';
import { closePools, sys } from '../src/db/pool.js';

const IDP = 'http://localhost:4999';
let app: FastifyInstance; let idp: http.Server;
let admin: Client; let T: { id: string; slug: string };
const domain = `${uniq('sso').replace(/[^a-z0-9]/g, '')}.nl`;

/** Tiny cross-host "browser": follows redirects, keeps cookies per host, submits the IdP's dev forms. */
async function browse(start: string) {
  const jars = new Map<string, Map<string, string>>();
  let url = start; let method = 'GET'; let body: string | undefined;
  for (let i = 0; i < 20; i++) {
    const u = new URL(url, BASE);
    const jar = jars.get(u.host) ?? new Map(); jars.set(u.host, jar);
    const headers: Record<string, string> = {};
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body) headers['content-type'] = 'application/x-www-form-urlencoded';
    const res = await fetch(u, { method, headers, body, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const k = kv.slice(0, kv.indexOf('=')); const v = kv.slice(kv.indexOf('=') + 1); if (v) jar.set(k, v); else jar.delete(k); }
    method = 'GET'; body = undefined;
    if (res.status >= 300 && res.status < 400) {
      const loc = new URL(res.headers.get('location')!, u).toString();
      if (new URL(loc).host === new URL(BASE).host && !new URL(loc).pathname.startsWith('/api/')) {
        return { final: new URL(loc), cookies: jars.get(new URL(BASE).host)! };
      }
      url = loc; continue;
    }
    const html = await res.text();
    const form = html.match(/<form[^>]*action="([^"]+)"[^>]*method="post"/i);
    if (!form) throw new Error(`Unexpected page ${u} ${res.status}: ${html.slice(0, 200)}`);
    const fields = new URLSearchParams();
    for (const [tag] of html.matchAll(/<input[^>]*>/g)) {
      const name = tag.match(/name="([^"]+)"/)?.[1]; if (name) fields.set(name, tag.match(/value="([^"]*)"/)?.[1] ?? '');
    }
    if (fields.has('login')) { fields.set('login', (globalThis as any).__ssoLogin); fields.set('password', 'x'); }
    url = new URL(form[1].replace(/&amp;/g, '&'), u).toString(); method = 'POST'; body = fields.toString();
  }
  throw new Error('too many hops');
}

beforeAll(async () => {
  app = await startServer();
  const provider = new Provider(IDP, {
    clients: [{ client_id: 'regie', client_secret: 'idp-secret-123', redirect_uris: [`${BASE}/api/auth/sso/oidc/callback`], token_endpoint_auth_method: 'client_secret_post' }],
    findAccount: async (_ctx: any, sub: string) => ({ accountId: sub, claims: async () => ({ sub, email: sub, email_verified: true, name: 'SSO ' + sub.split('@')[0] }) }),
    claims: { openid: ['sub'], email: ['email', 'email_verified'], profile: ['name'] },
    cookies: { keys: [crypto.randomBytes(16).toString('hex')] },
    jwks: undefined,
  } as any);
  (provider as any).proxy = true;
  provider.on('server_error', (_ctx: any, err: any) => console.error('IDP', err));
  idp = http.createServer(provider.callback());
  await new Promise<void>((r) => idp.listen(4999, '127.0.0.1', () => r()));
  const o = await makeUser();
  T = await makeTenant(o.id);
  admin = await login(o.email, o.password);
});
afterAll(async () => { await app.close(); idp.close(); await closePools(); });

describe('OIDC SSO per tenant', () => {
  let providerId: string;
  it('admin configures an OIDC provider; secret is never returned', async () => {
    const r = await admin.post(`/api/t/${T.slug}/admin/sso`, { type: 'oidc', name: 'Test IdP', domains: [domain], jit: true, default_role: 'editor',
      config: { issuer: IDP, client_id: 'regie', client_secret: 'idp-secret-123', allow_insecure: true } });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toContain('idp-secret-123');
    expect(r.json.config.has_client_secret).toBe(true);
    providerId = r.json.id;
    const t = await admin.post(`/api/t/${T.slug}/admin/sso/${providerId}/test`);
    expect(t.json.ok).toBe(true);
  });

  it('home-realm discovery routes users of the domain to SSO', async () => {
    const r = await new Client().post('/api/auth/discover', { email: `iemand@${domain}` });
    expect(r.json.method).toBe('sso');
    expect(r.json.url).toBe(`/api/auth/sso/${providerId}/start`);
  });

  it('full login via the IdP provisions the user just-in-time with the default role', async () => {
    const email = `jan@${domain}`;
    (globalThis as any).__ssoLogin = email;
    const { final, cookies } = await browse(`${BASE}/api/auth/sso/${providerId}/start`);
    expect(final.pathname).toBe(`/t/${T.slug}`);
    const c = new Client(); c.cookies = cookies;
    const me = await c.get('/api/auth/me');
    expect(me.json.user.email).toBe(email);
    expect(me.json.session.amr).toContain('sso');
    expect(me.json.tenants.find((x: any) => x.slug === T.slug).role).toBe('editor');
    expect((await c.get(`/api/t/${T.slug}/applications`)).status).toBe(200);
  });

  it('rejects users from other domains and replayed state', async () => {
    (globalThis as any).__ssoLogin = `boef@andere-${domain}`;
    const { final } = await browse(`${BASE}/api/auth/sso/${providerId}/start`);
    expect(final.pathname).toBe('/login');
    expect(final.searchParams.get('error')).toMatch(/domein/i);
    const replay = await fetch(`${BASE}/api/auth/sso/oidc/callback?state=bestaat-niet&code=x`, { redirect: 'manual' });
    expect(decodeURIComponent(replay.headers.get('location') ?? '')).toMatch(/verlopen/);
  });

  it('without JIT, unknown users are refused', async () => {
    await sys('UPDATE sso_providers SET jit = false WHERE id = $1', [providerId]);
    (globalThis as any).__ssoLogin = `nieuw@${domain}`;
    const { final } = await browse(`${BASE}/api/auth/sso/${providerId}/start`);
    expect(final.searchParams.get('error')).toMatch(/uitnodiging/);
    await sys('UPDATE sso_providers SET jit = true WHERE id = $1', [providerId]);
  });

  it('enforced SSO blocks password login for that domain', async () => {
    await sys('UPDATE sso_providers SET enforce = true WHERE id = $1', [providerId]);
    const u = await makeUser({ email: `wachtwoord@${domain}` });
    const r = await new Client().post('/api/auth/login', { email: u.email, password: u.password });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe('SSO_REQUIRED');
    await sys('UPDATE sso_providers SET enforce = false WHERE id = $1', [providerId]);
  });

  it('a domain can only belong to one tenant', async () => {
    const o2 = await makeUser(); const T2 = await makeTenant(o2.id); const a2 = await login(o2.email, o2.password);
    const r = await a2.post(`/api/t/${T2.slug}/admin/sso`, { type: 'oidc', name: 'Kaper', domains: [domain], config: { issuer: IDP, client_id: 'x' } });
    expect(r.status).toBe(400);
  });
});

describe('SAML configuration', () => {
  it('validates config, exposes SP metadata and rejects unsigned responses', async () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    void privateKey;
    const fakeCert = 'MIIC' + 'A'.repeat(200);
    const r = await admin.post(`/api/t/${T.slug}/admin/sso`, { type: 'saml', name: 'ADFS', domains: [], config: { entry_point: 'https://adfs.example.nl/adfs/ls/', idp_cert: fakeCert } });
    expect(r.status).toBe(200);
    expect(r.json.callback_url).toMatch(/\/acs$/);
    const md = await fetch(r.json.metadata_url.replace(/^http:\/\/localhost:3999/, BASE));
    expect(md.status).toBe(200);
    expect(await md.text()).toMatch(/EntityDescriptor/);
    const start = await fetch(`${BASE}/api/auth/sso/${r.json.id}/start`, { redirect: 'manual' });
    expect(start.headers.get('location')).toMatch(/^https:\/\/adfs\.example\.nl\/adfs\/ls\/\?SAMLRequest=/);
    const forged = Buffer.from('<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol"><saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"><saml:Subject><saml:NameID>ceo@example.nl</saml:NameID></saml:Subject></saml:Assertion></samlp:Response>').toString('base64');
    const acs = await fetch(`${BASE}/api/auth/sso/saml/${r.json.id}/acs`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ SAMLResponse: forged }), redirect: 'manual' });
    expect(acs.headers.get('location')).toMatch(/^\/login\?error=/);
    expect(acs.headers.get('set-cookie') ?? '').not.toMatch(/rp_session=[^;]+/);
  });
});

describe('SSO incidents are audited', () => {
  it('failed SAML responses and foreign-domain logins appear in the tenant audit log', async () => {
    await new Promise((r) => setTimeout(r, 200));
    const log = await admin.get(`/api/t/${T.slug}/audit?limit=200`);
    const items = log.json.items ?? log.json;
    expect(items.filter((x: any) => x.action === 'sso_failed').length).toBeGreaterThanOrEqual(2);
  });
});
