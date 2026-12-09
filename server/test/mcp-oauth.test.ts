import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { BASE, addMember, login, makeTenant, makeUser, startServer, type Client } from './helpers.js';
import { closePools } from '../src/db/pool.js';
import { pkceS256 } from '../src/lib/crypto.js';

let app: FastifyInstance;
let owner: Client; let viewer: Client;
let T: { id: string; slug: string }; let O: { id: string; slug: string };

async function mcp(token: string) {
  const c = new McpClient({ name: 'vitest', version: '1.0.0' });
  await c.connect(new StreamableHTTPClientTransport(new URL(BASE + '/mcp'), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return c;
}
const text = (r: any) => JSON.parse(r.content[0].text);
const form = (o: Record<string, string>) => fetch(BASE + '/oauth/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) }).then(async (r) => ({ status: r.status, json: await r.json() }));

beforeAll(async () => {
  app = await startServer();
  const o = await makeUser(); const v = await makeUser();
  T = await makeTenant(o.id, 'demo');
  O = await makeTenant(v.id, 'demo');
  await addMember(T.id, v.id, 'viewer');
  owner = await login(o.email, o.password);
  viewer = await login(v.email, v.password);
});
afterAll(async () => { await app.close(); await closePools(); });

describe('MCP with API tokens', () => {
  it('rejects missing/invalid tokens with a resource-metadata challenge', async () => {
    const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(r.status).toBe(401);
    expect(r.headers.get('www-authenticate')).toMatch(/resource_metadata=/);
  });

  it('read token: lists read tools only and answers questions', async () => {
    const tok = (await owner.post(`/api/t/${T.slug}/admin/tokens`, { name: 'Copilot', scopes: ['read'] })).json.token;
    const c = await mcp(tok);
    const names = (await c.listTools()).tools.map((t) => t.name);
    expect(names).toContain('search_applications');
    expect(names).not.toContain('propose_application_change');
    const s = text(await c.callTool({ name: 'portfolio_summary', arguments: {} }));
    expect(JSON.stringify(s)).toMatch(/\d/);
    const res = text(await c.callTool({ name: 'search_applications', arguments: { query: 'Zaak' } }));
    expect(JSON.stringify(res)).toMatch(/Zaak/i);
    await c.close();
  });

  it('write token: proposals become pending change requests, never direct edits', async () => {
    const tok = (await owner.post(`/api/t/${T.slug}/admin/tokens`, { name: 'Claude', scopes: ['read', 'write'] })).json.token;
    const c = await mcp(tok);
    const apps = (await owner.get(`/api/t/${T.slug}/applications`)).json.items;
    const target = apps[0];
    const r = text(await c.callTool({ name: 'propose_application_change', arguments: { application: target.id, changes: { short_description: 'Voorstel via MCP' }, reason: 'test' } }));
    expect(r.status).toBe('pending_review');
    const after = (await owner.get(`/api/t/${T.slug}/applications/${target.id}`)).json;
    expect(after.short_description).not.toBe('Voorstel via MCP');
    const crs = (await owner.get(`/api/t/${T.slug}/change-requests`)).json;
    const cr = (crs.items ?? crs).find((x: any) => x.id === r.change_request_id);
    expect(cr.status).toBe('pending');
    // a human approves in the UI
    expect((await owner.post(`/api/t/${T.slug}/change-requests/${cr.id}/decide`, { decision: 'approve' })).status).toBe(200);
    expect((await owner.get(`/api/t/${T.slug}/applications/${target.id}`)).json.short_description).toBe('Voorstel via MCP');
    // duplicate guard on new applications
    const dup = text(await c.callTool({ name: 'propose_new_application', arguments: { application: { name: target.name }, reason: 'x' } }));
    expect(dup.status).toBe('possible_duplicate');
    await c.close();
  });

  it('tokens are tenant-bound: cannot read another tenant via REST', async () => {
    const tok = (await owner.post(`/api/t/${T.slug}/admin/tokens`, { name: 'REST', scopes: ['read'] })).json.token;
    const r = await fetch(`${BASE}/api/t/${O.slug}/applications`, { headers: { authorization: `Bearer ${tok}` } });
    expect(r.status).toBe(403);
    const ok = await fetch(`${BASE}/api/t/${T.slug}/applications`, { headers: { authorization: `Bearer ${tok}` } });
    expect(ok.status).toBe(200);
  });

  it('revoked tokens stop working immediately', async () => {
    const created = await owner.post(`/api/t/${T.slug}/admin/tokens`, { name: 'Tijdelijk', scopes: ['read'] });
    const list = (await owner.get(`/api/t/${T.slug}/admin/tokens`)).json.tokens;
    const id = list.find((x: any) => x.name === 'Tijdelijk').id;
    await owner.del(`/api/t/${T.slug}/admin/tokens/${id}`);
    const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { authorization: `Bearer ${created.json.token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    expect(r.status).toBe(401);
  });
});

describe('OAuth 2.1 (DCR + PKCE) as used by Claude / ChatGPT connectors', () => {
  const redirect = 'https://claude.ai/api/mcp/auth_callback';
  let clientId: string;

  it('publishes discovery metadata', async () => {
    const prm = await (await fetch(BASE + '/.well-known/oauth-protected-resource/mcp')).json();
    expect(prm.resource).toMatch(/\/mcp$/);
    const as = await (await fetch(BASE + '/.well-known/oauth-authorization-server')).json();
    expect(as.code_challenge_methods_supported).toEqual(['S256']);
    expect(as.registration_endpoint).toMatch(/\/oauth\/register$/);
  });

  it('registers a client dynamically and rejects unsafe redirect URIs', async () => {
    const bad = await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['http://evil.example/cb'] }) });
    expect(bad.status).toBe(400);
    const r = await fetch(BASE + '/oauth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect] }) });
    expect(r.status).toBe(201);
    clientId = (await r.json()).client_id;
  });

  async function authorize(c: Client, tenant: string, scope: string) {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const q = { response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: pkceS256(verifier), code_challenge_method: 'S256', scope, state: 'xyz' };
    const az = await fetch(BASE + '/oauth/authorize?' + new URLSearchParams(q), { redirect: 'manual' });
    expect(az.status).toBe(302);
    expect(az.headers.get('location')).toMatch(/^\/oauth\/consent\?/);
    const info = await c.get('/api/oauth/client?' + new URLSearchParams(q));
    expect(info.json.client_name).toBe('Claude');
    const consent = await c.post('/api/oauth/consent', { ...q, tenant, approve: true });
    expect(consent.status).toBe(200);
    const url = new URL(consent.json.redirect);
    expect(url.searchParams.get('state')).toBe('xyz');
    return { code: url.searchParams.get('code')!, verifier };
  }

  it('full flow: authorize → consent → token → MCP → refresh rotation → revoke', async () => {
    const { code, verifier } = await authorize(owner, T.slug, 'read write');
    expect((await form({ grant_type: 'authorization_code', code, code_verifier: 'wrong'.repeat(10), client_id: clientId, redirect_uri: redirect })).json.error).toBe('invalid_grant');
    // a failed attempt burns the code (single use)
    const again = await authorize(owner, T.slug, 'read write');
    const tok = await form({ grant_type: 'authorization_code', code: again.code, code_verifier: again.verifier, client_id: clientId, redirect_uri: redirect });
    expect(tok.status).toBe(200);
    expect(tok.json.scope).toBe('read write');
    expect((await form({ grant_type: 'authorization_code', code: again.code, code_verifier: again.verifier, client_id: clientId, redirect_uri: redirect })).status).toBe(400);
    void code; void verifier;

    const c = await mcp(tok.json.access_token);
    expect((await c.listTools()).tools.map((t) => t.name)).toContain('propose_new_application');
    await c.close();

    const ref = await form({ grant_type: 'refresh_token', refresh_token: tok.json.refresh_token, client_id: clientId });
    expect(ref.status).toBe(200);
    expect((await form({ grant_type: 'refresh_token', refresh_token: tok.json.refresh_token, client_id: clientId })).status).toBe(400);

    await fetch(BASE + '/oauth/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: ref.json.access_token }) });
    await expect(mcp(ref.json.access_token)).rejects.toThrow();
  });

  it('viewers only ever get read scope', async () => {
    const { code, verifier } = await authorize(viewer, T.slug, 'read write');
    const tok = await form({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: clientId, redirect_uri: redirect });
    expect(tok.json.scope).toBe('read');
  });

  it('consent is refused for tenants the user does not belong to', async () => {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const q = { response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: pkceS256(verifier), code_challenge_method: 'S256' };
    const r = await owner.post('/api/oauth/consent', { ...q, tenant: O.slug, approve: true });
    expect(r.status).toBe(403);
  });

  it('deny returns access_denied to the client', async () => {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const q = { response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: pkceS256(verifier), code_challenge_method: 'S256', state: 's' };
    const r = await owner.post('/api/oauth/consent', { ...q, tenant: T.slug, approve: false });
    expect(new URL(r.json.redirect).searchParams.get('error')).toBe('access_denied');
  });
});
