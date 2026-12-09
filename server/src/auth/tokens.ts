import { sys } from '../db/pool.js';
import { sha256, randomToken } from '../lib/crypto.js';
import type { Actor, Role } from './session.js';

export const PAT_PREFIX = 'rp_pat_';
export const OAT_PREFIX = 'rp_oat_';
export const ORT_PREFIX = 'rp_ort_';

export function newPat() { const t = PAT_PREFIX + randomToken(32); return { token: t, hash: sha256(t), prefix: t.slice(0, 12) }; }

/** Resolve a bearer token (personal access token or OAuth access token) to an Actor. */
export async function actorFromBearer(token: string, channel: 'api' | 'mcp'): Promise<(Actor & { clientName?: string }) | null> {
  const h = sha256(token);
  if (token.startsWith(PAT_PREFIX)) {
    const r = await sys(`SELECT t.id, t.tenant_id, t.user_id, t.scopes, t.name, tn.slug, tn.status, m.role, u.name AS user_name
        FROM api_tokens t JOIN tenants tn ON tn.id = t.tenant_id JOIN users u ON u.id = t.user_id
        JOIN memberships m ON m.tenant_id = t.tenant_id AND m.user_id = t.user_id
       WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now())`, [h]);
    const row = r.rows[0];
    if (!row || row.status !== 'active') return null;
    sys('UPDATE api_tokens SET last_used_at = now() WHERE id = $1', [row.id]).catch(() => {});
    return { userId: row.user_id, tenantId: row.tenant_id, tenantSlug: row.slug, role: row.role as Role, channel,
      scopes: row.role === 'viewer' ? ['read'] : row.scopes, label: `${row.user_name} via token "${row.name}"`, clientName: row.name };
  }
  if (token.startsWith(OAT_PREFIX)) {
    const r = await sys(`SELECT o.id, o.tenant_id, o.user_id, o.scopes, c.name AS client_name, tn.slug, tn.status, m.role, u.name AS user_name
        FROM oauth_tokens o JOIN oauth_clients c ON c.client_id = o.client_id JOIN tenants tn ON tn.id = o.tenant_id
        JOIN users u ON u.id = o.user_id JOIN memberships m ON m.tenant_id = o.tenant_id AND m.user_id = o.user_id
       WHERE o.access_hash = $1 AND o.revoked_at IS NULL AND o.expires_at > now()`, [h]);
    const row = r.rows[0];
    if (!row || row.status !== 'active') return null;
    sys('UPDATE oauth_tokens SET last_used_at = now() WHERE id = $1', [row.id]).catch(() => {});
    return { userId: row.user_id, tenantId: row.tenant_id, tenantSlug: row.slug, role: row.role as Role, channel,
      scopes: row.role === 'viewer' ? ['read'] : row.scopes, label: `${row.user_name} via ${row.client_name}`, clientName: row.client_name };
  }
  return null;
}
