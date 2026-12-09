/**
 * OAuth 2.1 authorization server for MCP clients (Claude, ChatGPT, Copilot Studio).
 * - RFC 8414 metadata, RFC 9728 protected resource metadata, RFC 7591 dynamic client registration
 * - Authorization code + PKCE (S256 only), public clients, refresh-token rotation
 * - Consent happens in the SPA (/oauth/consent) using the normal (MFA/SSO-protected) session.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.js';
import { sys } from '../db/pool.js';
import { randomToken, sha256, pkceS256, safeEqual } from '../lib/crypto.js';
import { OAT_PREFIX, ORT_PREFIX } from '../auth/tokens.js';
import { requireUser, getTenantBySlug, getRole, tenantAccess } from '../auth/session.js';
import { badRequest, forbidden } from '../lib/errors.js';

const ACCESS_TTL = 3600;          // 1 hour
const REFRESH_TTL = 30 * 86400;   // 30 days

function validRedirect(u: string) {
  try {
    const url = new URL(u);
    if (url.hash) return false;
    if (url.protocol === 'https:') return true;
    if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return true;
    // custom schemes for native apps (e.g. cursor://, vscode://)
    return /^[a-z][a-z0-9+.-]+:$/.test(url.protocol) && !['http:', 'javascript:', 'data:', 'file:'].includes(url.protocol);
  } catch { return false; }
}

const authorizeSchema = z.object({
  response_type: z.literal('code'),
  client_id: z.string().min(1),
  redirect_uri: z.string().min(1),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.literal('S256'),
  scope: z.string().optional(),
  state: z.string().max(1000).optional(),
  resource: z.string().optional(),
});

function parseScopes(s?: string) {
  const req = (s ?? 'read').split(/\s+/).filter(Boolean);
  const out = req.filter((x) => x === 'read' || x === 'write');
  if (!out.includes('read')) out.unshift('read');
  return [...new Set(out)];
}

async function getClient(clientId: string) {
  return (await sys('SELECT * FROM oauth_clients WHERE client_id = $1', [clientId])).rows[0] ?? null;
}

async function issueTokens(clientId: string, userId: string, tenantId: string, scopes: string[]) {
  const access = OAT_PREFIX + randomToken(32);
  const refresh = ORT_PREFIX + randomToken(32);
  await sys(`INSERT INTO oauth_tokens(access_hash, refresh_hash, client_id, user_id, tenant_id, scopes, expires_at, refresh_expires_at)
             VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(secs => $7), now() + make_interval(secs => $8))`,
    [sha256(access), sha256(refresh), clientId, userId, tenantId, scopes, ACCESS_TTL, REFRESH_TTL]);
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: scopes.join(' ') };
}

export async function registerOAuth(app: FastifyInstance) {
  const issuer = config.publicUrl;
  const prm = () => ({
    resource: `${issuer}/mcp`, authorization_servers: [issuer], scopes_supported: ['read', 'write'],
    bearer_methods_supported: ['header'], resource_name: 'IT Regieplatform MCP',
  });
  app.get('/.well-known/oauth-protected-resource', async () => prm());
  app.get('/.well-known/oauth-protected-resource/mcp', async () => prm());
  const asMeta = async () => ({
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['read', 'write'],
  });
  app.get('/.well-known/oauth-authorization-server', asMeta);
  app.get('/.well-known/openid-configuration', asMeta);

  app.post('/oauth/register', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = z.object({
      client_name: z.string().max(200).optional(),
      redirect_uris: z.array(z.string()).min(1).max(10),
      token_endpoint_auth_method: z.string().optional(),
    }).passthrough().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_client_metadata', error_description: 'redirect_uris is verplicht' });
    if (!body.data.redirect_uris.every(validRedirect)) return reply.code(400).send({ error: 'invalid_redirect_uri' });
    const clientId = 'rpc_' + randomToken(16);
    const name = (body.data.client_name ?? 'MCP-client').slice(0, 200);
    await sys('INSERT INTO oauth_clients(client_id, name, redirect_uris) VALUES ($1,$2,$3)', [clientId, name, body.data.redirect_uris]);
    return reply.code(201).send({
      client_id: clientId, client_name: name, redirect_uris: body.data.redirect_uris, token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], client_id_issued_at: Math.floor(Date.now() / 1000),
    });
  });

  // Browser entry point: validate, then hand over to the SPA consent screen.
  app.get('/oauth/authorize', async (req, reply) => {
    const q = authorizeSchema.safeParse(req.query);
    if (!q.success) return reply.code(400).type('text/plain').send('Ongeldig autorisatieverzoek: ' + q.error.issues.map((i) => i.path.join('.')).join(', '));
    const client = await getClient(q.data.client_id);
    if (!client) return reply.code(400).type('text/plain').send('Onbekende client_id');
    if (!client.redirect_uris.includes(q.data.redirect_uri)) return reply.code(400).type('text/plain').send('redirect_uri niet geregistreerd');
    const params = new URLSearchParams(req.query as Record<string, string>);
    return reply.redirect(`/oauth/consent?${params.toString()}`);
  });

  // Consent info for the SPA
  app.get('/api/oauth/client', async (req) => {
    const q = authorizeSchema.parse(req.query);
    const client = await getClient(q.client_id);
    if (!client || !client.redirect_uris.includes(q.redirect_uri)) throw badRequest('Onbekende client of redirect_uri');
    return { client_name: client.name, redirect_host: new URL(q.redirect_uri).host, scopes: parseScopes(q.scope) };
  });

  app.post('/api/oauth/consent', async (req) => {
    const { user, session } = await requireUser(req);
    const body = authorizeSchema.extend({ tenant: z.string(), approve: z.boolean(), scopes: z.array(z.enum(['read', 'write'])).optional() }).parse(req.body);
    const client = await getClient(body.client_id);
    if (!client || !client.redirect_uris.includes(body.redirect_uri)) throw badRequest('Onbekende client of redirect_uri');
    const redirect = new URL(body.redirect_uri);
    if (body.state) redirect.searchParams.set('state', body.state);
    if (!body.approve) { redirect.searchParams.set('error', 'access_denied'); return { redirect: redirect.toString() }; }
    const tenant = await getTenantBySlug(body.tenant);
    if (!tenant) throw badRequest('Onbekende organisatie');
    const role = await getRole(tenant.id, user.id);
    const access = await tenantAccess(session, user, tenant, role);
    if (access !== 'OK') throw forbidden(`Geen toegang tot deze organisatie (${access})`);
    let scopes = parseScopes(body.scope);
    if (body.scopes) scopes = scopes.filter((s) => body.scopes!.includes(s));
    if (!scopes.includes('read')) scopes = ['read'];
    if (role === 'viewer') scopes = ['read'];
    const code = randomToken(32);
    await sys(`INSERT INTO oauth_codes(code_hash, client_id, user_id, tenant_id, redirect_uri, code_challenge, scopes, resource, expires_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now() + interval '5 minutes')`,
      [sha256(code), body.client_id, user.id, tenant.id, body.redirect_uri, body.code_challenge, scopes, body.resource ?? null]);
    redirect.searchParams.set('code', code);
    return { redirect: redirect.toString() };
  });

  app.post('/oauth/token', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, string>;
    reply.header('Cache-Control', 'no-store');
    const err = (code: string, desc: string, status = 400) => reply.code(status).send({ error: code, error_description: desc });
    if (b.grant_type === 'authorization_code') {
      if (!b.code || !b.code_verifier || !b.client_id || !b.redirect_uri) return err('invalid_request', 'code, code_verifier, client_id en redirect_uri zijn verplicht');
      const row = (await sys(`UPDATE oauth_codes SET used = true WHERE code_hash = $1 AND NOT used RETURNING *`, [sha256(b.code)])).rows[0];
      if (!row) return err('invalid_grant', 'Code ongeldig of al gebruikt');
      if (new Date(row.expires_at) < new Date()) return err('invalid_grant', 'Code verlopen');
      if (row.client_id !== b.client_id || row.redirect_uri !== b.redirect_uri) return err('invalid_grant', 'client_id/redirect_uri komt niet overeen');
      if (!safeEqual(pkceS256(b.code_verifier), row.code_challenge)) return err('invalid_grant', 'PKCE-verificatie mislukt');
      return issueTokens(row.client_id, row.user_id, row.tenant_id, row.scopes);
    }
    if (b.grant_type === 'refresh_token') {
      if (!b.refresh_token) return err('invalid_request', 'refresh_token is verplicht');
      const row = (await sys(`UPDATE oauth_tokens SET revoked_at = now() WHERE refresh_hash = $1 AND revoked_at IS NULL AND refresh_expires_at > now() RETURNING *`, [sha256(b.refresh_token)])).rows[0];
      if (!row) return err('invalid_grant', 'Refresh token ongeldig');
      if (b.client_id && b.client_id !== row.client_id) return err('invalid_grant', 'client_id komt niet overeen');
      const role = await getRole(row.tenant_id, row.user_id);
      if (!role) return err('invalid_grant', 'Gebruiker heeft geen toegang meer');
      return issueTokens(row.client_id, row.user_id, row.tenant_id, role === 'viewer' ? ['read'] : row.scopes);
    }
    return err('unsupported_grant_type', 'Alleen authorization_code en refresh_token');
  });

  app.post('/oauth/revoke', async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, string>;
    if (b.token) await sys(`UPDATE oauth_tokens SET revoked_at = now() WHERE (access_hash = $1 OR refresh_hash = $1) AND revoked_at IS NULL`, [sha256(b.token)]);
    return reply.code(200).send({});
  });
}
