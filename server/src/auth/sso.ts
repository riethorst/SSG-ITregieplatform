/**
 * Per-tenant SSO: OIDC (authorization code + PKCE) and SAML 2.0 (HTTP-POST binding).
 * Supports Entra ID, Okta, Google Workspace, ADFS, Keycloak, etc.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import * as oidc from 'openid-client';
import { SAML } from '@node-saml/node-saml';
import { z } from 'zod';
import { config } from '../config.js';
import { sys, withTenant } from '../db/pool.js';
import { audit } from '../domain/audit.js';
import { decrypt, encrypt, randomToken } from '../lib/crypto.js';
import { createSession, type Role } from './session.js';
import { AppError, badRequest } from '../lib/errors.js';

export interface SsoProviderRow {
  id: string; tenant_id: string; type: 'oidc' | 'saml'; name: string; enabled: boolean; domains: string[];
  enforce: boolean; jit: boolean; default_role: Role; config: any;
}

export const oidcConfigSchema = z.object({
  issuer: z.string().url(),
  client_id: z.string().min(1),
  client_secret: z.string().optional(), // write-only
  scopes: z.string().optional(),
  allow_insecure: z.boolean().optional(), // only for local test IdPs
});
export const samlConfigSchema = z.object({
  entry_point: z.string().url(),
  idp_issuer: z.string().optional(),
  idp_cert: z.string().min(20),
  sp_entity_id: z.string().optional(),
  email_attribute: z.string().optional(),
  name_attribute: z.string().optional(),
});

/** Store config with secrets encrypted; never return secrets to clients. */
export function sealConfig(type: 'oidc' | 'saml', raw: any, previous?: any) {
  if (type === 'oidc') {
    const c = oidcConfigSchema.parse(raw);
    const out: any = { issuer: c.issuer, client_id: c.client_id, scopes: c.scopes ?? 'openid email profile', allow_insecure: !!c.allow_insecure && !config.isProd };
    if (c.client_secret) out.client_secret_enc = encrypt(c.client_secret);
    else if (previous?.client_secret_enc) out.client_secret_enc = previous.client_secret_enc;
    return out;
  }
  return samlConfigSchema.parse(raw);
}
export function publicConfig(p: SsoProviderRow) {
  const { client_secret_enc, ...rest } = p.config ?? {};
  return { ...rest, has_client_secret: !!client_secret_enc };
}

const redirectUri = () => `${config.publicUrl}/api/auth/sso/oidc/callback`;
const acsUrl = (id: string) => `${config.publicUrl}/api/auth/sso/saml/${id}/acs`;
const spEntityId = (p: SsoProviderRow) => p.config.sp_entity_id || `${config.publicUrl}/saml/${p.id}`;

async function oidcClient(p: SsoProviderRow) {
  const secret = p.config.client_secret_enc ? decrypt(p.config.client_secret_enc) : undefined;
  const opts = p.config.allow_insecure ? { execute: [oidc.allowInsecureRequests] } : undefined;
  return oidc.discovery(new URL(p.config.issuer), p.config.client_id, secret ? { client_secret: secret } : undefined,
    secret ? oidc.ClientSecretPost(secret) : oidc.None(), opts as any);
}

function samlClient(p: SsoProviderRow) {
  return new SAML({
    entryPoint: p.config.entry_point,
    issuer: spEntityId(p),
    callbackUrl: acsUrl(p.id),
    idpCert: p.config.idp_cert.replace(/-----(BEGIN|END) CERTIFICATE-----|\s+/g, ''),
    idpIssuer: p.config.idp_issuer || undefined,
    audience: spEntityId(p),
    wantAssertionsSigned: true,
    wantAuthnResponseSigned: false,
    acceptedClockSkewMs: 120_000,
  });
}

export async function getProvider(id: string): Promise<SsoProviderRow | null> {
  return (await sys<SsoProviderRow>('SELECT * FROM sso_providers WHERE id = $1', [id])).rows[0] ?? null;
}

/** Home realm discovery by e-mail domain. */
export async function discoverByEmail(email: string) {
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) return null;
  const r = await sys(`SELECT p.id, p.name, p.enforce, t.name AS tenant_name, t.slug FROM sso_providers p JOIN tenants t ON t.id = p.tenant_id
      WHERE p.enabled AND $1 = ANY(p.domains) AND t.status = 'active' ORDER BY p.enforce DESC LIMIT 1`, [domain]);
  return r.rows[0] ?? null;
}

async function saveFlow(data: unknown) {
  const id = randomToken(24);
  await sys(`INSERT INTO auth_flows(id, data, expires_at) VALUES ($1, $2, now() + interval '10 minutes')`, [id, JSON.stringify(data)]);
  sys(`DELETE FROM auth_flows WHERE expires_at < now()`).catch(() => {});
  return id;
}
async function takeFlow(id: string) {
  const r = await sys(`DELETE FROM auth_flows WHERE id = $1 AND expires_at > now() RETURNING data`, [id]);
  return r.rows[0]?.data ?? null;
}

/** Find or JIT-provision the user and membership; returns user id. */
async function provision(p: SsoProviderRow, email: string, name: string) {
  const domain = email.split('@')[1]?.toLowerCase();
  if (p.domains.length && !p.domains.includes(domain)) throw new AppError(403, 'SSO_DOMAIN', `Het domein ${domain} hoort niet bij deze SSO-koppeling`);
  let user = (await sys('SELECT id FROM users WHERE email = $1', [email])).rows[0];
  if (!user) {
    if (!p.jit) throw new AppError(403, 'SSO_NO_ACCOUNT', 'Er is geen account voor dit e-mailadres. Vraag een beheerder om een uitnodiging.');
    user = (await sys('INSERT INTO users(email, name) VALUES ($1, $2) RETURNING id', [email, name || email.split('@')[0]])).rows[0];
  }
  const m = await sys('SELECT role FROM memberships WHERE tenant_id = $1 AND user_id = $2', [p.tenant_id, user.id]);
  if (!m.rowCount) {
    if (!p.jit) throw new AppError(403, 'SSO_NO_MEMBERSHIP', 'Je hebt nog geen toegang tot deze organisatie. Vraag een beheerder om een uitnodiging.');
    await sys('INSERT INTO memberships(tenant_id, user_id, role) VALUES ($1,$2,$3)', [p.tenant_id, user.id, p.default_role]);
  }
  return user.id as string;
}

function ssoError(reply: FastifyReply, e: any, p?: SsoProviderRow | null) {
  const msg = e instanceof AppError ? e.message : 'Inloggen via SSO is mislukt. Probeer het opnieuw of neem contact op met je beheerder.';
  const ref = randomToken(6);
  reply.log.warn({ err: e?.message, ref }, 'sso failure');
  if (p) {
    // Security incident trail for the tenant admin (invalid signatures, foreign domains, unknown users)
    withTenant(p.tenant_id, (db) => audit(db, null, { action: 'sso_failed', entityType: 'sso', entityId: p.id,
      summary: `Mislukte SSO-login via "${p.name}" (ref ${ref}): ${String(e?.message ?? e).slice(0, 200)}` })).catch(() => {});
  }
  return reply.redirect(`/login?error=${encodeURIComponent(msg)}&ref=${ref}`);
}

export async function testProvider(p: SsoProviderRow): Promise<{ ok: boolean; message: string }> {
  try {
    if (p.type === 'oidc') {
      const c = await oidcClient(p);
      const md = c.serverMetadata();
      return { ok: true, message: `Verbonden met ${md.issuer}` };
    }
    const s = samlClient(p);
    await s.getAuthorizeUrlAsync('test', undefined, {});
    return { ok: true, message: 'SAML-configuratie geldig (certificaat en entry point gelezen)' };
  } catch (e: any) {
    return { ok: false, message: String(e?.message ?? e).slice(0, 300) };
  }
}

export async function registerSso(app: FastifyInstance) {
  app.get('/api/auth/sso/:id/start', async (req: FastifyRequest<{ Params: { id: string }; Querystring: { next?: string } }>, reply) => {
    const p = await getProvider(req.params.id);
    if (!p || !p.enabled) return ssoError(reply, badRequest('Onbekende SSO-koppeling'));
    const next = typeof req.query.next === 'string' && req.query.next.startsWith('/') && !req.query.next.startsWith('//') ? req.query.next : '/';
    try {
      if (p.type === 'oidc') {
        const c = await oidcClient(p);
        const verifier = oidc.randomPKCECodeVerifier();
        const nonce = oidc.randomNonce();
        const state = await saveFlow({ provider: p.id, verifier, nonce, next });
        const url = oidc.buildAuthorizationUrl(c, {
          redirect_uri: redirectUri(), scope: p.config.scopes || 'openid email profile', state, nonce,
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256',
        });
        return reply.redirect(url.href);
      }
      const relay = await saveFlow({ provider: p.id, next });
      const url = await samlClient(p).getAuthorizeUrlAsync(relay, undefined, {});
      return reply.redirect(url);
    } catch (e) { return ssoError(reply, e); }
  });

  app.get('/api/auth/sso/oidc/callback', async (req: FastifyRequest<{ Querystring: Record<string, string> }>, reply) => {
    let p: SsoProviderRow | null = null;
    try {
      if (req.query.error) throw new AppError(400, 'SSO', req.query.error_description || req.query.error);
      const flow = await takeFlow(req.query.state ?? '');
      if (!flow) throw new AppError(400, 'SSO_STATE', 'De inlogsessie is verlopen. Probeer opnieuw.');
      p = await getProvider(flow.provider);
      if (!p || !p.enabled) throw badRequest('SSO-koppeling niet (meer) actief');
      const c = await oidcClient(p);
      const current = new URL(redirectUri());
      for (const [k, v] of Object.entries(req.query)) current.searchParams.set(k, v);
      const tokens = await oidc.authorizationCodeGrant(c, current, { pkceCodeVerifier: flow.verifier, expectedState: req.query.state, expectedNonce: flow.nonce });
      const claims = tokens.claims() as any;
      let email = claims?.email || claims?.preferred_username || claims?.upn;
      let name = claims?.name;
      if (!email && tokens.access_token) {
        const ui = await oidc.fetchUserInfo(c, tokens.access_token, claims.sub);
        email = ui.email; name = name ?? ui.name;
      }
      if (!email || !String(email).includes('@')) throw new AppError(400, 'SSO_EMAIL', 'De identity provider gaf geen e-mailadres terug');
      const userId = await provision(p, String(email).toLowerCase(), name);
      await createSession(reply, req, userId, { mfaPending: false, amr: ['sso'], ssoTenantId: p.tenant_id });
      const slug = (await sys('SELECT slug FROM tenants WHERE id = $1', [p.tenant_id])).rows[0].slug;
      return reply.redirect(flow.next && flow.next !== '/' ? flow.next : `/t/${slug}`);
    } catch (e) { return ssoError(reply, e, p); }
  });

  app.post('/api/auth/sso/saml/:id/acs', async (req: FastifyRequest<{ Params: { id: string }; Body: Record<string, string> }>, reply) => {
    let p: SsoProviderRow | null = null;
    try {
      p = await getProvider(req.params.id);
      if (!p || !p.enabled || p.type !== 'saml') throw badRequest('Onbekende SSO-koppeling');
      const flow = req.body?.RelayState ? await takeFlow(req.body.RelayState) : null; // IdP-initiated allowed without flow
      const { profile } = await samlClient(p).validatePostResponseAsync({ SAMLResponse: req.body.SAMLResponse });
      if (!profile) throw badRequest('Lege SAML-respons');
      const attr = (k?: string) => (k ? (profile as any)[k] : undefined);
      const email = String(attr(p.config.email_attribute) || profile.email || profile.mail ||
        (profile as any)['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] || profile.nameID || '').toLowerCase();
      const name = String(attr(p.config.name_attribute) || (profile as any)['http://schemas.microsoft.com/identity/claims/displayname'] ||
        (profile as any)['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] || '');
      if (!email.includes('@')) throw new AppError(400, 'SSO_EMAIL', 'De SAML-respons bevat geen e-mailadres');
      const userId = await provision(p, email, name);
      await createSession(reply, req, userId, { mfaPending: false, amr: ['sso'], ssoTenantId: p.tenant_id });
      const slug = (await sys('SELECT slug FROM tenants WHERE id = $1', [p.tenant_id])).rows[0].slug;
      return reply.redirect(flow?.next && flow.next !== '/' ? flow.next : `/t/${slug}`);
    } catch (e) { return ssoError(reply, e, p); }
  });

  app.get('/api/auth/sso/saml/:id/metadata', async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
    const p = await getProvider(req.params.id);
    if (!p || p.type !== 'saml') return reply.code(404).send();
    const xml = samlClient(p).generateServiceProviderMetadata(null, null);
    return reply.type('application/xml').send(xml);
  });
}
