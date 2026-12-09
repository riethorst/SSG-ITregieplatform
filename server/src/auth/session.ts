import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { sys } from '../db/pool.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export type Role = 'owner' | 'admin' | 'editor' | 'viewer';
export const roleRank: Record<Role, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };

export interface SessionRow {
  id: string; user_id: string; mfa_pending: boolean; amr: string[]; sso_tenant_id: string | null;
  expires_at: Date; last_seen_at: Date;
}
export interface UserRow {
  id: string; email: string; name: string; password_hash: string | null; mfa_enabled: boolean;
  mfa_secret_enc: string | null; recovery_codes: string[]; is_platform_admin: boolean; locale: string; theme: string;
}
export interface TenantRow {
  id: string; slug: string; name: string; plan: string; status: string; require_mfa: boolean; settings: any; created_at: Date;
}

/** Actor: who is acting, in which tenant, through which channel, with which permissions. */
export interface Actor {
  userId: string;
  tenantId: string;
  tenantSlug: string;
  role: Role;
  channel: 'ui' | 'api' | 'mcp' | 'ai';
  scopes: string[]; // 'read' | 'write'
  label: string;
}

export function can(actor: Actor, min: Role) {
  return roleRank[actor.role] >= roleRank[min];
}
export function requireRole(actor: Actor, min: Role) {
  if (!can(actor, min)) throw forbidden('Je rol heeft hiervoor onvoldoende rechten');
  if (min !== 'viewer' && !actor.scopes.includes('write')) throw forbidden('Dit token heeft alleen leesrechten');
}

export async function createSession(reply: FastifyReply, req: FastifyRequest, userId: string,
  opts: { mfaPending: boolean; amr: string[]; ssoTenantId?: string | null }) {
  const token = randomToken();
  const expires = new Date(Date.now() + config.sessionAbsoluteDays * 864e5);
  await sys(
    `INSERT INTO sessions(token_hash,user_id,mfa_pending,amr,sso_tenant_id,ip,user_agent,expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [sha256(token), userId, opts.mfaPending, opts.amr, opts.ssoTenantId ?? null, req.ip, String(req.headers['user-agent'] ?? '').slice(0, 300), expires],
  );
  reply.setCookie(config.cookieName, token, {
    path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProd, expires,
  });
  if (!opts.mfaPending) await sys('UPDATE users SET last_login_at = now() WHERE id = $1', [userId]);
}

export async function loadSession(req: FastifyRequest): Promise<{ session: SessionRow; user: UserRow } | null> {
  const token = req.cookies?.[config.cookieName];
  if (!token) return null;
  const r = await sys(
    `SELECT s.id, s.user_id, s.mfa_pending, s.amr, s.sso_tenant_id, s.expires_at, s.last_seen_at,
            row_to_json(u.*) AS user
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()
        AND s.last_seen_at > now() - make_interval(hours => $2)`,
    [sha256(token), config.sessionIdleHours],
  );
  if (!r.rowCount) return null;
  const row = r.rows[0];
  // touch at most once per minute
  if (Date.now() - new Date(row.last_seen_at).getTime() > 60_000) {
    sys('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [row.id]).catch(() => {});
  }
  const { user, ...session } = row;
  return { session, user };
}

export async function destroySession(req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies?.[config.cookieName];
  if (token) await sys('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  reply.clearCookie(config.cookieName, { path: '/' });
}

export async function requireUser(req: FastifyRequest) {
  const s = await loadSession(req);
  if (!s) throw unauthorized();
  if (s.session.mfa_pending) throw unauthorized('MFA-verificatie vereist');
  return s;
}

export type AccessReason = 'OK' | 'NO_MEMBERSHIP' | 'SUSPENDED' | 'SSO_REQUIRED' | 'MFA_SETUP_REQUIRED' | 'MFA_REQUIRED';

/** Central tenant access policy for interactive sessions. */
export async function tenantAccess(session: SessionRow, user: UserRow, tenant: TenantRow, role: Role | null): Promise<AccessReason> {
  if (!role) return 'NO_MEMBERSHIP';
  if (tenant.status !== 'active') return 'SUSPENDED';
  const viaSso = session.amr.includes('sso') && session.sso_tenant_id === tenant.id;
  if (!viaSso) {
    const domain = user.email.split('@')[1]?.toLowerCase() ?? '';
    const enforced = await sys(
      `SELECT 1 FROM sso_providers WHERE tenant_id = $1 AND enabled AND enforce AND $2 = ANY(domains) LIMIT 1`,
      [tenant.id, domain],
    );
    if (enforced.rowCount) return 'SSO_REQUIRED';
    if (tenant.require_mfa) {
      if (!user.mfa_enabled) return 'MFA_SETUP_REQUIRED';
      if (!session.amr.includes('mfa')) return 'MFA_REQUIRED';
    }
  }
  return 'OK';
}

export async function getTenantBySlug(slug: string): Promise<TenantRow | null> {
  const r = await sys<TenantRow>('SELECT * FROM tenants WHERE slug = $1', [slug]);
  return r.rows[0] ?? null;
}
export async function getRole(tenantId: string, userId: string): Promise<Role | null> {
  const r = await sys('SELECT role FROM memberships WHERE tenant_id = $1 AND user_id = $2', [tenantId, userId]);
  return (r.rows[0]?.role as Role) ?? null;
}
