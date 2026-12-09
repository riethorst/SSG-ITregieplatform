import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sys, withTenant, type Db } from '../db/pool.js';
import { requireUser, getTenantBySlug, getRole, tenantAccess, requireRole, type Actor, type TenantRow } from '../auth/session.js';
import { actorFromBearer, newPat } from '../auth/tokens.js';
import { AppError, badRequest, forbidden, notFound } from '../lib/errors.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import * as apps from '../domain/applications.js';
import * as ent from '../domain/entities.js';
import * as ins from '../domain/insights.js';
import * as wf from '../domain/workflow.js';
import { importApplications, exportApplications, autoMap, IMPORT_FIELDS } from '../domain/importExport.js';
import { sealConfig, publicConfig, testProvider, getProvider, type SsoProviderRow } from '../auth/sso.js';
import { sealAiSettings, publicAiSettings } from '../ai/gateway.js';
import { chat } from '../ai/assistant.js';
import { audit } from '../domain/audit.js';
import { config } from '../config.js';

type Req = FastifyRequest<{ Params: Record<string, string>; Querystring: Record<string, string>; Body: any }>;
interface Ctx { actor: Actor; tenant: TenantRow }

/** Resolve the acting principal for /api/t/:slug/* (session cookie or bearer token). */
async function resolve(req: Req): Promise<Ctx> {
  const tenant = await getTenantBySlug(req.params.slug);
  if (!tenant) throw notFound('Organisatie niet gevonden');
  const auth = String(req.headers.authorization ?? '');
  if (auth.toLowerCase().startsWith('bearer ')) {
    const actor = await actorFromBearer(auth.slice(7).trim(), 'api');
    if (!actor) throw new AppError(401, 'UNAUTHORIZED', 'Ongeldig of verlopen token');
    if (actor.tenantId !== tenant.id) throw forbidden('Token hoort bij een andere organisatie');
    return { actor, tenant };
  }
  const { user, session } = await requireUser(req);
  if (req.method !== 'GET' && req.headers['x-regie-csrf'] !== '1') throw forbidden('CSRF-controle mislukt');
  const role = await getRole(tenant.id, user.id);
  const access = await tenantAccess(session, user, tenant, role);
  if (access !== 'OK') throw new AppError(403, access, access === 'NO_MEMBERSHIP' ? 'Je hebt geen toegang tot deze organisatie' : 'Aanvullende verificatie vereist');
  return { actor: { userId: user.id, tenantId: tenant.id, tenantSlug: tenant.slug, role: role!, channel: 'ui', scopes: ['read', 'write'], label: user.name }, tenant };
}

export async function registerTenantRoutes(app: FastifyInstance) {
  const base = '/api/t/:slug';
  /** Helper: route that runs inside a tenant transaction. */
  const r = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', path: string, fn: (db: Db, ctx: Ctx, req: Req) => Promise<unknown>) => {
    app.route({ method, url: base + path, handler: async (req: any, reply) => {
      const ctx = await resolve(req);
      const out = await withTenant(ctx.tenant.id, (db) => fn(db, ctx, req));
      if (out && typeof out === 'object' && (out as any).__raw) {
        const o = out as any; reply.header('content-type', o.type); if (o.filename) reply.header('content-disposition', `attachment; filename="${o.filename}"`);
        return reply.send(o.body);
      }
      return out;
    } });
  };
  const members = async (tenantId: string) => (await sys(`SELECT u.id, u.name, u.email, m.role, u.mfa_enabled, u.last_login_at, m.created_at
      FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = $1 ORDER BY u.name`, [tenantId])).rows;

  // ---------- Context ----------
  r('GET', '/context', async (db, { actor, tenant }) => {
    const [caps, orgs, vendors, fields, contracts] = await Promise.all([
      db.query('SELECT id, name, code, parent_id FROM capabilities ORDER BY sort, code NULLS LAST, name'),
      db.query('SELECT id, name, parent_id FROM org_units ORDER BY name'),
      db.query('SELECT id, name FROM vendors ORDER BY lower(name)'),
      db.query('SELECT * FROM custom_field_defs ORDER BY sort, label'),
      db.query('SELECT id, name, vendor_id FROM contracts ORDER BY name'),
    ]);
    const counts = (await db.query(`SELECT (SELECT count(*) FROM applications WHERE deleted_at IS NULL)::int AS applications,
        (SELECT count(*) FROM tasks WHERE assignee_id = $1 AND status = 'open')::int AS my_tasks,
        (SELECT count(*) FROM change_requests WHERE status = 'pending')::int AS pending_changes,
        (SELECT count(*) FROM campaigns)::int AS campaigns,
        (SELECT count(*) FROM applications WHERE deleted_at IS NULL AND business_owner_id IS NOT NULL)::int AS owned`, [actor.userId])).rows[0];
    const tokens = (await sys(`SELECT (SELECT count(*) FROM api_tokens WHERE tenant_id = $1 AND revoked_at IS NULL)::int + (SELECT count(*) FROM oauth_tokens WHERE tenant_id = $1)::int AS n`, [tenant.id])).rows[0].n;
    return {
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name, plan: tenant.plan, require_mfa: tenant.require_mfa, ai_enabled: (tenant.settings?.ai?.provider ?? 'none') !== 'none' },
      role: actor.role, members: await members(tenant.id), capabilities: caps.rows, org_units: orgs.rows, vendors: vendors.rows, contracts: contracts.rows,
      custom_fields: fields.rows, counts: { ...counts, ai_connections: tokens }, mcp_url: `${config.publicUrl}/mcp`,
    };
  });

  // ---------- Applications ----------
  r('GET', '/applications', (db, _c, req) => apps.listApplications(db, apps.listQuerySchema.parse(req.query)));
  r('POST', '/applications', (db, { actor }, req) => apps.createApplication(db, actor, apps.createApplicationSchema.parse(req.body)));
  r('POST', '/applications/bulk', (db, { actor }, req) => {
    const b = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), patch: z.record(z.string(), z.any()).optional(), action: z.enum(['update', 'delete', 'verify']) }).parse(req.body);
    if (b.action === 'delete') return Promise.all(b.ids.map((id) => apps.deleteApplication(db, actor, id))).then(() => ({ updated: b.ids.length }));
    if (b.action === 'verify') return (async () => { for (const id of b.ids) await apps.verifyApplication(db, actor, id); return { updated: b.ids.length }; })();
    return apps.bulkUpdate(db, actor, b.ids, b.patch ?? {});
  });
  r('GET', '/applications/similar', (db, _c, req) => apps.findSimilar(db, String(req.query.name ?? ''), req.query.exclude || undefined));
  r('GET', '/applications/:id', (db, _c, req) => apps.getApplication(db, req.params.id));
  r('PATCH', '/applications/:id', (db, { actor }, req) => apps.updateApplication(db, actor, req.params.id, apps.updateApplicationSchema.parse(req.body)));
  r('DELETE', '/applications/:id', (db, { actor }, req) => apps.deleteApplication(db, actor, req.params.id));
  r('POST', '/applications/:id/restore', (db, { actor }, req) => apps.restoreApplication(db, actor, req.params.id));
  r('POST', '/applications/:id/verify', (db, { actor }, req) => apps.verifyApplication(db, actor, req.params.id));
  r('GET', '/applications/:id/impact', (db, _c, req) => ins.impactAnalysis(db, req.params.id));
  r('GET', '/applications/:id/audit', (db, _c, req) => wf.auditLog(db, { entity_id: req.params.id, limit: 50 }));

  // ---------- Import / export ----------
  r('POST', '/import', async (db, { actor, tenant }, req) => {
    const lookup = new Map((await members(tenant.id)).map((m) => [String(m.email).toLowerCase(), m.id as string]));
    return importApplications(db, actor, req.body, lookup);
  });
  r('POST', '/import/automap', async (_db, _c, req) => ({ mapping: autoMap(z.object({ headers: z.array(z.string()) }).parse(req.body).headers), fields: Object.keys(IMPORT_FIELDS) }));
  r('GET', '/export', async (db, { tenant }, req) => {
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const kind = req.query.kind === 'algoritmeregister' ? 'algoritmeregister' : 'all';
    const body = await exportApplications(db, format, kind);
    const date = new Date().toISOString().slice(0, 10);
    return { __raw: true, type: format === 'json' ? 'application/json' : 'text/csv; charset=utf-8', filename: `${tenant.slug}-${kind === 'all' ? 'applicaties' : kind}-${date}.${format}`, body };
  });

  // ---------- Generic entities ----------
  const kindOk = (k: string) => { if (!ent.ENTITIES[k]) throw notFound(); return k; };
  r('GET', `/e/:kind`, (db, _c, req) => ent.listEntities(db, kindOk(req.params.kind), req.query.q));
  r('POST', `/e/:kind`, (db, { actor }, req) => ent.createEntity(db, actor, kindOk(req.params.kind), req.body));
  r('GET', `/e/:kind/:id`, (db, _c, req) => ent.getEntity(db, kindOk(req.params.kind), req.params.id));
  r('PATCH', `/e/:kind/:id`, (db, { actor }, req) => ent.updateEntity(db, actor, kindOk(req.params.kind), req.params.id, req.body));
  r('DELETE', `/e/:kind/:id`, (db, { actor }, req) => ent.deleteEntity(db, actor, kindOk(req.params.kind), req.params.id));
  r('POST', '/capabilities/template', async (db, { actor }, req) => {
    requireRole(actor, 'admin');
    const t = z.object({ template: z.enum(['gemma', 'generic']) }).parse(req.body).template;
    if ((await db.query('SELECT 1 FROM capabilities LIMIT 1')).rowCount) throw badRequest('Er bestaan al capabilities');
    const { applyCapabilities } = await import('../domain/tenants.js');
    const { GEMMA, GENERIC } = await import('../domain/templates.js');
    await applyCapabilities(db, t === 'gemma' ? GEMMA : GENERIC);
    await audit(db, actor, { action: 'create', entityType: 'capability', summary: `Capability-sjabloon ${t} geladen` });
    return { ok: true };
  });
  r('POST', '/demo-data', async (db, { actor, tenant }) => {
    requireRole(actor, 'admin');
    if ((await db.query('SELECT 1 FROM applications LIMIT 1')).rowCount) throw badRequest('Voorbeelddata kan alleen in een lege omgeving');
    const hasCaps = !!(await db.query('SELECT 1 FROM capabilities LIMIT 1')).rowCount;
    const { seedDemoPortfolio } = await import('../domain/demo.js');
    const { applyCapabilities } = await import('../domain/tenants.js');
    const { GEMMA } = await import('../domain/templates.js');
    if (!hasCaps) await applyCapabilities(db, GEMMA);
    await seedDemoPortfolio(db, actor.userId);
    await audit(db, actor, { action: 'create', entityType: 'tenant', entityId: tenant.id, summary: 'Voorbeelddata geladen' });
    return { ok: true };
  });

  // ---------- Insights ----------
  r('GET', '/dashboard', (db, { actor }) => ins.dashboard(db, actor.userId));
  r('GET', '/harmonisation', async (db) => ({ duplicates: await ins.duplicateCandidates(db), overlap: await ins.capabilityOverlap(db) }));
  r('GET', '/capability-map', (db) => ins.capabilityMap(db));
  r('GET', '/compliance', (db) => ins.compliance(db));
  r('GET', '/lifecycle', (db) => ins.lifecycleRisks(db));
  r('GET', '/costs', (db) => ins.costs(db));

  // ---------- Workflow ----------
  r('GET', '/campaigns', (db) => wf.listCampaigns(db));
  r('POST', '/campaigns', (db, { actor }, req) => wf.createCampaign(db, actor, req.body));
  r('POST', '/campaigns/:id/close', (db, { actor }, req) => wf.closeCampaign(db, actor, req.params.id));
  r('GET', '/tasks', (db, { actor }, req) => wf.listTasks(db, actor, { mine: req.query.all !== 'true', status: req.query.status || undefined }));
  r('POST', '/tasks/:id/status', (db, { actor }, req) => wf.setTaskStatus(db, actor, req.params.id, z.object({ status: z.enum(['open', 'done', 'dismissed']) }).parse(req.body).status));
  r('GET', '/change-requests', (db, _c, req) => wf.listChangeRequests(db, req.query.status || undefined));
  r('POST', '/change-requests', (db, { actor }, req) => wf.proposeChange(db, actor, req.body));
  r('POST', '/change-requests/:id/decide', (db, { actor }, req) => {
    const b = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().max(1000).optional() }).parse(req.body);
    return wf.decideChange(db, actor, req.params.id, b.decision, b.note);
  });
  r('GET', '/audit', (db, _c, req) => wf.auditLog(db, { limit: Number(req.query.limit ?? 100), before: req.query.before ? Number(req.query.before) : undefined, channel: req.query.channel || undefined }));
  r('POST', '/ces', (db, { actor }, req) => wf.submitCes(db, actor, req.body));
  r('GET', '/ces/due', (db, { actor }, req) => wf.cesDue(db, actor, String(req.query.task ?? '')));
  r('GET', '/ces', (db, { actor }) => { requireRole(actor, 'admin'); return wf.cesReport(db); });

  // ---------- AI assistant ----------
  r('POST', '/assistant', async (db, { actor, tenant }, req) => {
    const s = tenant.settings?.ai;
    const user = (await sys('SELECT locale FROM users WHERE id = $1', [actor.userId])).rows[0];
    const res = await chat(db, actor, s ?? { provider: 'none', redact_pii: true }, tenant.name, user?.locale ?? 'nl', req.body);
    await db.query(`INSERT INTO ai_usage(tenant_id, user_id, provider, model, tokens_in, tokens_out, redactions) VALUES (current_setting('app.tenant_id')::uuid, $1,$2,$3,$4,$5,$6)`,
      [actor.userId, s.provider, res.usage.model, res.usage.in, res.usage.out, res.usage.redactions]);
    return res;
  });

  // ================= Administration (admin/owner) =================
  const admin = (actor: Actor) => requireRole(actor, 'admin');

  r('GET', '/admin/members', async (_db, { actor, tenant }) => {
    admin(actor);
    const inv = (await sys(`SELECT id, email, role, expires_at, created_at FROM invitations WHERE tenant_id = $1 AND accepted_at IS NULL AND expires_at > now() ORDER BY created_at DESC`, [tenant.id])).rows;
    return { members: await members(tenant.id), invitations: inv };
  });
  r('POST', '/admin/invitations', async (db, { actor, tenant }, req) => {
    admin(actor);
    const b = z.object({ email: z.string().trim().toLowerCase().email(), role: z.enum(['admin', 'editor', 'viewer']) }).parse(req.body);
    if ((await sys(`SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = $1 AND u.email = $2`, [tenant.id, b.email])).rowCount) throw badRequest('Deze persoon is al lid');
    const token = randomToken(24);
    await sys(`INSERT INTO invitations(tenant_id, email, role, token_hash, expires_at, created_by) VALUES ($1,$2,$3,$4, now() + interval '14 days', $5)`, [tenant.id, b.email, b.role, sha256(token), actor.userId]);
    await audit(db, actor, { action: 'invite', entityType: 'member', summary: `${b.email} uitgenodigd als ${b.role}` });
    return { link: `${config.publicUrl}/invite/${token}`, email: b.email };
  });
  r('DELETE', '/admin/invitations/:id', async (_db, { actor, tenant }, req) => { admin(actor); await sys('DELETE FROM invitations WHERE id = $1 AND tenant_id = $2', [req.params.id, tenant.id]); return { ok: true }; });
  r('PATCH', '/admin/members/:userId', async (db, { actor, tenant }, req) => {
    admin(actor);
    const b = z.object({ role: z.enum(['owner', 'admin', 'editor', 'viewer']) }).parse(req.body);
    if (b.role === 'owner' && actor.role !== 'owner') throw forbidden('Alleen een eigenaar kan eigenaren aanwijzen');
    const cur = (await sys('SELECT role FROM memberships WHERE tenant_id = $1 AND user_id = $2', [tenant.id, req.params.userId])).rows[0];
    if (!cur) throw notFound();
    if (cur.role === 'owner' && actor.role !== 'owner') throw forbidden('Alleen een eigenaar kan een eigenaar wijzigen');
    if (cur.role === 'owner' && b.role !== 'owner') {
      const n = (await sys(`SELECT count(*)::int AS n FROM memberships WHERE tenant_id = $1 AND role = 'owner'`, [tenant.id])).rows[0].n;
      if (n <= 1) throw badRequest('Er moet minimaal één eigenaar blijven');
    }
    await sys('UPDATE memberships SET role = $3 WHERE tenant_id = $1 AND user_id = $2', [tenant.id, req.params.userId, b.role]);
    await audit(db, actor, { action: 'role', entityType: 'member', entityId: req.params.userId, summary: `Rol gewijzigd naar ${b.role}` });
    return { ok: true };
  });
  r('DELETE', '/admin/members/:userId', async (db, { actor, tenant }, req) => {
    admin(actor);
    const cur = (await sys('SELECT role FROM memberships WHERE tenant_id = $1 AND user_id = $2', [tenant.id, req.params.userId])).rows[0];
    if (!cur) throw notFound();
    if (cur.role === 'owner') throw badRequest('Maak eerst iemand anders eigenaar of wijzig deze rol');
    await sys('DELETE FROM memberships WHERE tenant_id = $1 AND user_id = $2', [tenant.id, req.params.userId]);
    await sys('UPDATE api_tokens SET revoked_at = now() WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL', [tenant.id, req.params.userId]);
    await sys('UPDATE oauth_tokens SET revoked_at = now() WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL', [tenant.id, req.params.userId]);
    await audit(db, actor, { action: 'remove', entityType: 'member', entityId: req.params.userId, summary: 'Lid verwijderd' });
    return { ok: true };
  });
  r('POST', '/admin/members/:userId/reset-mfa', async (db, { actor, tenant }, req) => {
    if (actor.role !== 'owner') throw forbidden('Alleen een eigenaar kan MFA resetten');
    if (!(await sys('SELECT 1 FROM memberships WHERE tenant_id = $1 AND user_id = $2', [tenant.id, req.params.userId])).rowCount) throw notFound();
    await sys(`UPDATE users SET mfa_enabled = false, mfa_secret_enc = NULL, recovery_codes = '{}' WHERE id = $1`, [req.params.userId]);
    await sys('DELETE FROM sessions WHERE user_id = $1', [req.params.userId]);
    await audit(db, actor, { action: 'reset_mfa', entityType: 'member', entityId: req.params.userId, summary: 'MFA gereset door eigenaar' });
    return { ok: true };
  });

  r('GET', '/admin/settings', async (_db, { actor, tenant }) => {
    admin(actor);
    return { name: tenant.name, slug: tenant.slug, plan: tenant.plan, require_mfa: tenant.require_mfa, ai: publicAiSettings(tenant.settings?.ai) };
  });
  r('PATCH', '/admin/settings', async (db, { actor, tenant }, req) => {
    admin(actor);
    const b = z.object({ name: z.string().trim().min(2).max(200).optional(), require_mfa: z.boolean().optional(), ai: z.any().optional() }).parse(req.body);
    const settings = { ...(tenant.settings ?? {}) };
    if (b.ai !== undefined) settings.ai = sealAiSettings(b.ai, tenant.settings?.ai);
    await sys('UPDATE tenants SET name = coalesce($2, name), require_mfa = coalesce($3, require_mfa), settings = $4 WHERE id = $1',
      [tenant.id, b.name ?? null, b.require_mfa ?? null, JSON.stringify(settings)]);
    await audit(db, actor, { action: 'update', entityType: 'tenant', entityId: tenant.id, summary: `Instellingen gewijzigd (${Object.keys(b).join(', ')})` });
    const t = (await sys('SELECT * FROM tenants WHERE id = $1', [tenant.id])).rows[0];
    return { name: t.name, slug: t.slug, plan: t.plan, require_mfa: t.require_mfa, ai: publicAiSettings(t.settings?.ai) };
  });
  r('GET', '/admin/ai-usage', async (db, { actor }) => {
    admin(actor);
    return (await db.query(`SELECT date_trunc('day', created_at)::date AS day, provider, model, sum(tokens_in)::int AS tokens_in, sum(tokens_out)::int AS tokens_out,
      count(*)::int AS requests, sum(redactions)::int AS redactions FROM ai_usage WHERE created_at > now() - interval '30 days' GROUP BY 1,2,3 ORDER BY 1 DESC`)).rows;
  });

  // SSO providers
  const ssoBody = z.object({
    type: z.enum(['oidc', 'saml']), name: z.string().trim().min(1).max(100), enabled: z.boolean().default(true),
    domains: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'Ongeldig domein')).max(20).default([]),
    enforce: z.boolean().default(false), jit: z.boolean().default(true), default_role: z.enum(['admin', 'editor', 'viewer']).default('viewer'), config: z.any(),
  });
  const ssoOut = (p: SsoProviderRow) => ({ ...p, config: publicConfig(p), callback_url: p.type === 'oidc' ? `${config.publicUrl}/api/auth/sso/oidc/callback` : `${config.publicUrl}/api/auth/sso/saml/${p.id}/acs`,
    metadata_url: p.type === 'saml' ? `${config.publicUrl}/api/auth/sso/saml/${p.id}/metadata` : undefined, login_url: `${config.publicUrl}/api/auth/sso/${p.id}/start` });
  const domainTaken = async (domains: string[], tenantId: string, exceptId?: string) => {
    const r = await sys(`SELECT d FROM sso_providers p, unnest(p.domains) d WHERE d = ANY($1) AND p.tenant_id <> $2 AND ($3::uuid IS NULL OR p.id <> $3) LIMIT 1`, [domains, tenantId, exceptId ?? null]);
    if (r.rowCount) throw badRequest(`Het domein ${r.rows[0].d} is al gekoppeld aan een andere organisatie`);
  };
  r('GET', '/admin/sso', async (_db, { actor, tenant }) => { admin(actor); return (await sys<SsoProviderRow>('SELECT * FROM sso_providers WHERE tenant_id = $1 ORDER BY created_at', [tenant.id])).rows.map(ssoOut); });
  r('POST', '/admin/sso', async (db, { actor, tenant }, req) => {
    admin(actor);
    const b = ssoBody.parse(req.body);
    await domainTaken(b.domains, tenant.id);
    const p = (await sys<SsoProviderRow>(`INSERT INTO sso_providers(tenant_id, type, name, enabled, domains, enforce, jit, default_role, config) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [tenant.id, b.type, b.name, b.enabled, b.domains, b.enforce, b.jit, b.default_role, JSON.stringify(sealConfig(b.type, b.config))])).rows[0];
    await audit(db, actor, { action: 'create', entityType: 'sso', entityId: p.id, summary: `SSO-koppeling "${b.name}" (${b.type}) aangemaakt` });
    return ssoOut(p);
  });
  r('PATCH', '/admin/sso/:id', async (db, { actor, tenant }, req) => {
    admin(actor);
    const prev = await getProvider(req.params.id);
    if (!prev || prev.tenant_id !== tenant.id) throw notFound();
    const b = ssoBody.partial().parse(req.body);
    if (b.domains) await domainTaken(b.domains, tenant.id, prev.id);
    const cfg = b.config ? sealConfig(prev.type, { ...publicConfig(prev), ...b.config }, prev.config) : prev.config;
    const p = (await sys<SsoProviderRow>(`UPDATE sso_providers SET name = coalesce($2, name), enabled = coalesce($3, enabled), domains = coalesce($4, domains), enforce = coalesce($5, enforce),
        jit = coalesce($6, jit), default_role = coalesce($7, default_role), config = $8 WHERE id = $1 RETURNING *`,
      [prev.id, b.name ?? null, b.enabled ?? null, b.domains ?? null, b.enforce ?? null, b.jit ?? null, b.default_role ?? null, JSON.stringify(cfg)])).rows[0];
    await audit(db, actor, { action: 'update', entityType: 'sso', entityId: p.id, summary: `SSO-koppeling "${p.name}" gewijzigd` });
    return ssoOut(p);
  });
  r('DELETE', '/admin/sso/:id', async (db, { actor, tenant }, req) => {
    admin(actor);
    const r2 = await sys('DELETE FROM sso_providers WHERE id = $1 AND tenant_id = $2 RETURNING name', [req.params.id, tenant.id]);
    if (!r2.rowCount) throw notFound();
    await audit(db, actor, { action: 'delete', entityType: 'sso', entityId: req.params.id, summary: `SSO-koppeling "${r2.rows[0].name}" verwijderd` });
    return { ok: true };
  });
  r('POST', '/admin/sso/:id/test', async (_db, { actor, tenant }, req) => {
    admin(actor);
    const p = await getProvider(req.params.id);
    if (!p || p.tenant_id !== tenant.id) throw notFound();
    const res = await testProvider(p);
    await sys('UPDATE sso_providers SET last_test_at = now(), last_test_ok = $2, last_test_message = $3 WHERE id = $1', [p.id, res.ok, res.message]);
    return res;
  });

  // API tokens & AI connections
  r('GET', '/admin/tokens', async (_db, { actor, tenant }) => {
    admin(actor);
    const pats = (await sys(`SELECT t.id, t.name, t.prefix, t.scopes, t.last_used_at, t.expires_at, t.created_at, u.name AS user_name FROM api_tokens t JOIN users u ON u.id = t.user_id
        WHERE t.tenant_id = $1 AND t.revoked_at IS NULL ORDER BY t.created_at DESC`, [tenant.id])).rows;
    const oauth = (await sys(`SELECT c.client_id, c.name AS client_name, u.name AS user_name, max(o.last_used_at) AS last_used_at, min(o.created_at) AS created_at,
        (array_agg(o.scopes ORDER BY o.created_at DESC))[1] AS scopes
        FROM oauth_tokens o JOIN oauth_clients c ON c.client_id = o.client_id JOIN users u ON u.id = o.user_id
        WHERE o.tenant_id = $1 AND o.revoked_at IS NULL AND (o.expires_at > now() OR o.refresh_expires_at > now()) GROUP BY c.client_id, c.name, u.name ORDER BY 4 DESC NULLS LAST`, [tenant.id])).rows;
    return { tokens: pats, oauth };
  });
  r('POST', '/admin/tokens', async (db, { actor, tenant }, req) => {
    admin(actor);
    const b = z.object({ name: z.string().trim().min(1).max(100), scopes: z.array(z.enum(['read', 'write'])).min(1), expires_days: z.number().int().min(1).max(730).nullable().optional() }).parse(req.body);
    const scopes = [...new Set(['read', ...b.scopes])];
    const t = newPat();
    await sys(`INSERT INTO api_tokens(tenant_id, user_id, name, token_hash, prefix, scopes, expires_at) VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $7::int IS NULL THEN NULL ELSE now() + make_interval(days => $7::int) END)`,
      [tenant.id, actor.userId, b.name, t.hash, t.prefix, scopes, b.expires_days ?? null]);
    await audit(db, actor, { action: 'create', entityType: 'api_token', summary: `API-token "${b.name}" aangemaakt (${scopes.join(', ')})` });
    return { token: t.token, name: b.name, scopes };
  });
  r('DELETE', '/admin/tokens/:id', async (db, { actor, tenant }, req) => {
    admin(actor);
    const x = await sys('UPDATE api_tokens SET revoked_at = now() WHERE id = $1 AND tenant_id = $2 AND revoked_at IS NULL RETURNING name', [req.params.id, tenant.id]);
    if (!x.rowCount) throw notFound();
    await audit(db, actor, { action: 'revoke', entityType: 'api_token', entityId: req.params.id, summary: `API-token "${x.rows[0].name}" ingetrokken` });
    return { ok: true };
  });
  r('DELETE', '/admin/oauth/:clientId', async (db, { actor, tenant }, req) => {
    admin(actor);
    await sys('UPDATE oauth_tokens SET revoked_at = now() WHERE client_id = $1 AND tenant_id = $2 AND revoked_at IS NULL', [req.params.clientId, tenant.id]);
    await audit(db, actor, { action: 'revoke', entityType: 'oauth', entityId: req.params.clientId, summary: 'AI-koppeling (OAuth) ingetrokken' });
    return { ok: true };
  });
}
