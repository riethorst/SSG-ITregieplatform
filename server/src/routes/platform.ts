import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sys } from '../db/pool.js';
import { requireUser } from '../auth/session.js';
import { forbidden, notFound, badRequest } from '../lib/errors.js';
import { createTenant } from '../domain/tenants.js';

/** SaaS operator console (platform admins only). Aggregates only; no tenant business data is exposed. */
export async function registerPlatformRoutes(app: FastifyInstance) {
  const guard = async (req: any) => {
    const { user } = await requireUser(req);
    if (!user.is_platform_admin) throw forbidden('Alleen voor platformbeheerders');
    if (req.method !== 'GET' && req.headers['x-regie-csrf'] !== '1') throw forbidden('CSRF-controle mislukt');
    return user;
  };
  app.get('/api/platform/tenants', async (req) => {
    await guard(req);
    return (await sys(`SELECT t.id, t.slug, t.name, t.plan, t.status, t.require_mfa, t.created_at,
        (SELECT count(*) FROM memberships m WHERE m.tenant_id = t.id)::int AS members,
        (SELECT count(*) FROM applications a WHERE a.tenant_id = t.id AND a.deleted_at IS NULL)::int AS applications,
        (SELECT count(*) FROM sso_providers p WHERE p.tenant_id = t.id AND p.enabled)::int AS sso_providers,
        (SELECT max(s.last_seen_at) FROM sessions s JOIN memberships m ON m.user_id = s.user_id WHERE m.tenant_id = t.id) AS last_active,
        (SELECT round(avg(score)::numeric, 1)::float FROM ces_responses c WHERE c.tenant_id = t.id) AS ces
       FROM tenants t ORDER BY t.created_at DESC`)).rows;
  });
  app.post('/api/platform/tenants', async (req) => {
    await guard(req);
    const b = z.object({ name: z.string().trim().min(2).max(200), slug: z.string().optional(), owner_email: z.string().trim().toLowerCase().email(),
      plan: z.enum(['free', 'pro', 'enterprise']).default('pro'), template: z.enum(['gemma', 'generic', 'demo', 'empty']).default('gemma') }).parse(req.body);
    const owner = (await sys('SELECT id FROM users WHERE email = $1', [b.owner_email])).rows[0];
    if (!owner) throw badRequest('Eigenaar heeft nog geen account. Laat de eigenaar eerst een account aanmaken, of maak de organisatie aan met je eigen account en nodig de eigenaar uit.');
    const t = await createTenant({ name: b.name, slug: b.slug, ownerId: owner.id, template: b.template, plan: b.plan });
    return t;
  });
  app.patch('/api/platform/tenants/:id', async (req) => {
    await guard(req);
    const b = z.object({ plan: z.enum(['free', 'pro', 'enterprise']).optional(), status: z.enum(['active', 'suspended']).optional() }).parse(req.body);
    const r = await sys('UPDATE tenants SET plan = coalesce($2, plan), status = coalesce($3, status) WHERE id = $1 RETURNING *', [(req.params as any).id, b.plan ?? null, b.status ?? null]);
    if (!r.rowCount) throw notFound();
    return r.rows[0];
  });
  app.get('/api/platform/stats', async (req) => {
    await guard(req);
    return (await sys(`SELECT (SELECT count(*) FROM tenants)::int AS tenants, (SELECT count(*) FROM users)::int AS users,
      (SELECT count(*) FROM applications WHERE deleted_at IS NULL)::int AS applications,
      (SELECT count(*) FROM users WHERE mfa_enabled)::int AS mfa_users,
      (SELECT count(*) FROM sessions WHERE last_seen_at > now() - interval '7 days')::int AS active_sessions_7d,
      (SELECT round(avg(score)::numeric, 2)::float FROM ces_responses) AS ces_avg, (SELECT count(*) FROM ces_responses)::int AS ces_n`)).rows[0];
  });
}
