import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import QRCode from 'qrcode';
import { sys } from '../db/pool.js';
import {
  hashPassword, verifyPassword, generateTotpSecret, totpUri, verifyTotp, encrypt, decrypt, generateRecoveryCodes, sha256,
} from '../lib/crypto.js';
import { createSession, destroySession, loadSession, requireUser, tenantAccess, type TenantRow, type Role } from './session.js';
import { discoverByEmail } from './sso.js';
import { AppError, badRequest, unauthorized } from '../lib/errors.js';
import { createTenant } from '../domain/tenants.js';

const email = z.string().trim().toLowerCase().email('Ongeldig e-mailadres').max(254);
const password = z.string().min(10, 'Wachtwoord moet minimaal 10 tekens zijn').max(200);
const authLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
/** Password guessing: 5 attempts per minute per account per IP (keyed on e-mail so a shared office NAT is not locked out). */
const loginLimit = { config: { rateLimit: { max: 5, timeWindow: '1 minute', hook: 'preHandler' as const,
  keyGenerator: (req: any) => `login:${req.ip}:${String(req.body?.email ?? '').trim().toLowerCase()}` } } };

export async function meResponse(userId: string, session: { amr: string[]; sso_tenant_id: string | null; mfa_pending: boolean; id: string }) {
  const user = (await sys('SELECT id, email, name, mfa_enabled, is_platform_admin, locale, theme, password_hash IS NOT NULL AS has_password, array_length(recovery_codes, 1) AS recovery_left FROM users WHERE id = $1', [userId])).rows[0];
  const tenants = (await sys<TenantRow & { role: Role }>(`SELECT t.*, m.role FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 ORDER BY t.name`, [userId])).rows;
  const full = (await sys('SELECT * FROM users WHERE id = $1', [userId])).rows[0];
  const list = [];
  for (const t of tenants) {
    list.push({ id: t.id, slug: t.slug, name: t.name, role: t.role, plan: t.plan, require_mfa: t.require_mfa,
      access: await tenantAccess(session as any, full, t, t.role) });
  }
  return { user: { ...user, recovery_left: user.recovery_left ?? 0 }, session: { amr: session.amr, mfa_pending: session.mfa_pending }, tenants: list };
}

export async function registerAuth(app: FastifyInstance) {
  app.post('/api/auth/discover', authLimit, async (req) => {
    const b = z.object({ email }).parse(req.body);
    const p = await discoverByEmail(b.email);
    if (p) return { method: 'sso', provider: { id: p.id, name: p.name, tenant: p.tenant_name }, enforce: p.enforce, url: `/api/auth/sso/${p.id}/start` };
    return { method: 'password' };
  });

  app.post('/api/auth/signup', authLimit, async (req, reply) => {
    const b = z.object({ name: z.string().trim().min(1).max(200), email, password, organization: z.string().trim().min(2).max(200),
      template: z.enum(['gemma', 'generic', 'demo', 'empty']).default('demo') }).parse(req.body);
    const p = await discoverByEmail(b.email);
    if (p?.enforce) throw badRequest(`Jouw organisatie gebruikt SSO (${p.name}). Log in via SSO.`);
    if ((await sys('SELECT 1 FROM users WHERE email = $1', [b.email])).rowCount) throw new AppError(409, 'EMAIL_TAKEN', 'Er bestaat al een account met dit e-mailadres. Log in of herstel je wachtwoord.');
    const user = (await sys('INSERT INTO users(email, name, password_hash) VALUES ($1,$2,$3) RETURNING id', [b.email, b.name, await hashPassword(b.password)])).rows[0];
    const tenant = await createTenant({ name: b.organization, ownerId: user.id, template: b.template });
    await createSession(reply, req, user.id, { mfaPending: false, amr: ['pwd'] });
    return { ok: true, tenant: { slug: tenant.slug, name: tenant.name } };
  });

  app.post('/api/auth/login', loginLimit, async (req, reply) => {
    const b = z.object({ email, password: z.string().min(1).max(200) }).parse(req.body);
    const p = await discoverByEmail(b.email);
    if (p?.enforce) return reply.code(409).send({ code: 'SSO_REQUIRED', message: `Log in via ${p.name}`, url: `/api/auth/sso/${p.id}/start` });
    const user = (await sys('SELECT * FROM users WHERE email = $1', [b.email])).rows[0];
    const ok = await verifyPassword(b.password, user?.password_hash);
    if (!user || !ok) throw unauthorized('E-mailadres of wachtwoord klopt niet');
    await createSession(reply, req, user.id, { mfaPending: user.mfa_enabled, amr: user.mfa_enabled ? ['pwd'] : ['pwd'] });
    return { mfaRequired: user.mfa_enabled };
  });

  app.post('/api/auth/mfa/verify', authLimit, async (req) => {
    const s = await loadSession(req);
    if (!s) throw unauthorized();
    const b = z.object({ code: z.string().max(20) }).parse(req.body);
    const u = s.user;
    if (!u.mfa_enabled || !u.mfa_secret_enc) throw badRequest('MFA is niet ingesteld');
    const code = b.code.trim().toLowerCase();
    let ok = verifyTotp(decrypt(u.mfa_secret_enc), code);
    let usedRecovery = false;
    if (!ok && /^[0-9a-f]{5}-[0-9a-f]{5}$/.test(code)) {
      const h = sha256(code);
      if (u.recovery_codes.includes(h)) {
        await sys('UPDATE users SET recovery_codes = array_remove(recovery_codes, $2) WHERE id = $1', [u.id, h]);
        ok = true; usedRecovery = true;
      }
    }
    if (!ok) throw new AppError(401, 'MFA_INVALID', 'De code klopt niet. Controleer de tijd op je telefoon en probeer opnieuw.');
    await sys(`UPDATE sessions SET mfa_pending = false, amr = array(SELECT DISTINCT unnest(amr || '{mfa}'::text[])) WHERE id = $1`, [s.session.id]);
    await sys('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
    return { ok: true, usedRecovery };
  });

  app.post('/api/auth/logout', async (req, reply) => { await destroySession(req, reply); return { ok: true }; });

  app.get('/api/auth/me', async (req) => {
    const s = await loadSession(req);
    if (!s) throw unauthorized();
    if (s.session.mfa_pending) return { mfaPending: true };
    return meResponse(s.user.id, s.session);
  });

  app.patch('/api/auth/me', async (req) => {
    const { user, session } = await requireUser(req);
    const b = z.object({ name: z.string().trim().min(1).max(200).optional(), locale: z.enum(['nl', 'en']).optional(), theme: z.enum(['system', 'light', 'dark']).optional() }).parse(req.body);
    const sets = Object.entries(b).filter(([, v]) => v !== undefined);
    if (sets.length) await sys(`UPDATE users SET ${sets.map(([k], i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [user.id, ...sets.map(([, v]) => v)]);
    return meResponse(user.id, session);
  });

  app.post('/api/auth/password', authLimit, async (req) => {
    const { user } = await requireUser(req);
    const b = z.object({ current: z.string().optional(), password }).parse(req.body);
    if (user.password_hash && !(await verifyPassword(b.current ?? '', user.password_hash))) throw badRequest('Huidig wachtwoord klopt niet');
    await sys('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hashPassword(b.password)]);
    return { ok: true };
  });

  // MFA enrolment: allowed for fully-authenticated sessions, and for sessions that must set up MFA for a tenant
  app.post('/api/auth/mfa/setup', async (req) => {
    const { user } = await requireUser(req);
    if (user.mfa_enabled) throw badRequest('MFA is al actief');
    const secret = generateTotpSecret();
    await sys('UPDATE users SET mfa_secret_enc = $2 WHERE id = $1', [user.id, encrypt(secret)]);
    const uri = totpUri(secret, user.email);
    return { secret, uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
  });

  app.post('/api/auth/mfa/enable', authLimit, async (req) => {
    const { user, session } = await requireUser(req);
    const b = z.object({ code: z.string() }).parse(req.body);
    if (!user.mfa_secret_enc) throw badRequest('Start eerst de MFA-instelling');
    if (!verifyTotp(decrypt(user.mfa_secret_enc), b.code)) throw new AppError(400, 'MFA_INVALID', 'De code klopt niet. Probeer de volgende code uit je app.');
    const codes = generateRecoveryCodes();
    await sys('UPDATE users SET mfa_enabled = true, recovery_codes = $2 WHERE id = $1', [user.id, codes.map(sha256)]);
    await sys(`UPDATE sessions SET amr = array(SELECT DISTINCT unnest(amr || '{mfa}'::text[])) WHERE id = $1`, [session.id]);
    return { recoveryCodes: codes };
  });

  app.post('/api/auth/mfa/recovery-codes', authLimit, async (req) => {
    const { user } = await requireUser(req);
    const b = z.object({ code: z.string() }).parse(req.body);
    if (!user.mfa_enabled || !verifyTotp(decrypt(user.mfa_secret_enc!), b.code)) throw new AppError(400, 'MFA_INVALID', 'De code klopt niet');
    const codes = generateRecoveryCodes();
    await sys('UPDATE users SET recovery_codes = $2 WHERE id = $1', [user.id, codes.map(sha256)]);
    return { recoveryCodes: codes };
  });

  app.post('/api/auth/mfa/disable', authLimit, async (req) => {
    const { user } = await requireUser(req);
    const b = z.object({ code: z.string() }).parse(req.body);
    if (!user.mfa_enabled || !verifyTotp(decrypt(user.mfa_secret_enc!), b.code)) throw new AppError(400, 'MFA_INVALID', 'De code klopt niet');
    const strict = await sys(`SELECT t.name FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 AND t.require_mfa LIMIT 1`, [user.id]);
    if (strict.rowCount) throw badRequest(`MFA is verplicht binnen ${strict.rows[0].name}; uitschakelen is niet mogelijk`);
    await sys(`UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, recovery_codes = '{}' WHERE id = $1`, [user.id]);
    return { ok: true };
  });

  app.get('/api/auth/sessions', async (req) => {
    const { user, session } = await requireUser(req);
    const r = await sys('SELECT id, ip, user_agent, amr, created_at, last_seen_at FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY last_seen_at DESC', [user.id]);
    return r.rows.map((x) => ({ ...x, current: x.id === session.id }));
  });
  app.delete('/api/auth/sessions/:id', async (req) => {
    const { user } = await requireUser(req);
    await sys('DELETE FROM sessions WHERE id = $1 AND user_id = $2', [(req.params as any).id, user.id]);
    return { ok: true };
  });

  // Invitations
  app.get('/api/auth/invitations/:token', async (req) => {
    const inv = (await sys(`SELECT i.email, i.role, i.expires_at, i.accepted_at, t.name AS tenant_name, t.slug,
        (SELECT 1 FROM users u WHERE u.email = i.email) IS NOT NULL AS has_account
        FROM invitations i JOIN tenants t ON t.id = i.tenant_id WHERE i.token_hash = $1`, [sha256((req.params as any).token)])).rows[0];
    if (!inv || inv.accepted_at || new Date(inv.expires_at) < new Date()) throw new AppError(404, 'INVITE_INVALID', 'Deze uitnodiging is ongeldig of verlopen');
    const sso = await discoverByEmail(inv.email);
    return { ...inv, sso: sso ? { id: sso.id, name: sso.name, url: `/api/auth/sso/${sso.id}/start?next=/t/${inv.slug}` } : null };
  });
  app.post('/api/auth/invitations/:token/accept', authLimit, async (req, reply) => {
    const token = (req.params as any).token as string;
    const inv = (await sys(`SELECT * FROM invitations WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()`, [sha256(token)])).rows[0];
    if (!inv) throw new AppError(404, 'INVITE_INVALID', 'Deze uitnodiging is ongeldig of verlopen');
    const b = z.object({ name: z.string().trim().min(1).max(200).optional(), password: password.optional() }).parse(req.body ?? {});
    const s = await loadSession(req);
    let userId: string;
    if (s && !s.session.mfa_pending) {
      if (s.user.email.toLowerCase() !== String(inv.email).toLowerCase()) throw badRequest(`Deze uitnodiging is voor ${inv.email}. Log eerst uit.`);
      userId = s.user.id;
    } else {
      const existing = (await sys('SELECT id FROM users WHERE email = $1', [inv.email])).rows[0];
      if (existing) throw new AppError(409, 'LOGIN_FIRST', 'Er bestaat al een account voor dit e-mailadres. Log eerst in en open de uitnodiging opnieuw.');
      if (!b.name || !b.password) throw badRequest('Naam en wachtwoord zijn verplicht');
      userId = (await sys('INSERT INTO users(email, name, password_hash) VALUES ($1,$2,$3) RETURNING id', [inv.email, b.name, await hashPassword(b.password)])).rows[0].id;
      await createSession(reply, req, userId, { mfaPending: false, amr: ['pwd'] });
    }
    await sys(`INSERT INTO memberships(tenant_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT (tenant_id, user_id) DO NOTHING`, [inv.tenant_id, userId, inv.role]);
    await sys('UPDATE invitations SET accepted_at = now() WHERE id = $1', [inv.id]);
    const slug = (await sys('SELECT slug FROM tenants WHERE id = $1', [inv.tenant_id])).rows[0].slug;
    return { ok: true, slug };
  });

  app.post('/api/auth/tenants', async (req) => {
    const { user } = await requireUser(req);
    const b = z.object({ name: z.string().trim().min(2).max(200), template: z.enum(['gemma', 'generic', 'demo', 'empty']).default('gemma') }).parse(req.body);
    const t = await createTenant({ name: b.name, ownerId: user.id, template: b.template });
    return { slug: t.slug, name: t.name };
  });
}
