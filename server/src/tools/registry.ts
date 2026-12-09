/**
 * One tool registry, many interfaces (constitution III).
 * Used by: MCP server (Claude, ChatGPT, Copilot), the in-app AI assistant, and tests.
 * Writes never mutate directly: they create change requests a human approves (AI.Backbone human validation).
 */
import { z } from 'zod';
import type { Db } from '../db/pool.js';
import type { Actor } from '../auth/session.js';
import { listApplications, getApplication, findSimilar, LIFECYCLES, CRITICALITY, HOSTING, applicationFields } from '../domain/applications.js';
import { listEntities } from '../domain/entities.js';
import { dashboard, duplicateCandidates, capabilityOverlap, compliance, lifecycleRisks, costs, impactAnalysis } from '../domain/insights.js';
import { proposeChange } from '../domain/workflow.js';
import { notFound, forbidden } from '../lib/errors.js';

export interface ToolCtx { db: Db; actor: Actor; clientName?: string }
export interface ToolDef<S extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  scope: 'read' | 'write';
  input: S;
  handler: (ctx: ToolCtx, args: z.infer<z.ZodObject<S>>) => Promise<unknown>;
}

const compact = (a: any) => ({
  id: a.id, name: a.name, description: a.short_description ?? undefined, lifecycle: a.lifecycle, criticality: a.criticality ?? undefined,
  hosting: a.hosting ?? undefined, vendor: a.vendor_name ?? undefined, business_owner: a.business_owner_name ?? undefined,
  capabilities: (a.capabilities ?? []).map((c: any) => c.name), time: a.time_class ?? undefined, annual_cost: a.annual_cost ?? undefined,
  personal_data: a.personal_data ?? undefined, bio: a.bio_level ?? undefined, ai_system: a.is_ai_system || undefined,
  quality: a.quality, last_verified_at: a.last_verified_at ?? undefined,
});

async function resolveApp(db: Db, ref: string) {
  if (/^[0-9a-f-]{36}$/i.test(ref)) return getApplication(db, ref);
  const exact = await db.query(`SELECT id FROM applications WHERE deleted_at IS NULL AND lower(name) = lower($1) LIMIT 1`, [ref]);
  if (exact.rowCount) return getApplication(db, exact.rows[0].id);
  const sim = await findSimilar(db, ref);
  if (sim.length) return getApplication(db, sim[0].id);
  throw notFound(`Geen applicatie gevonden voor "${ref}"`);
}

const t = <S extends z.ZodRawShape>(d: ToolDef<S>) => d as unknown as ToolDef;

export const TOOLS: ToolDef[] = [
  t({
    name: 'search_applications', title: 'Zoek applicaties', scope: 'read',
    description: 'Search the application portfolio (CMDB) of the current organisation. Supports free text and filters. Returns compact records with quality score.',
    input: {
      query: z.string().optional().describe('Free text: name, description, vendor, tag'),
      lifecycle: z.array(z.enum(LIFECYCLES)).optional(),
      criticality: z.array(z.enum(CRITICALITY)).optional(),
      hosting: z.array(z.enum(HOSTING)).optional(),
      time_class: z.array(z.enum(['tolerate', 'invest', 'migrate', 'eliminate'])).optional(),
      personal_data: z.array(z.enum(['none', 'regular', 'special'])).optional(),
      ai_system: z.boolean().optional(),
      nis2_critical: z.boolean().optional(),
      stale_only: z.boolean().optional().describe('Only applications not verified in the last 180 days'),
      limit: z.number().int().min(1).max(200).optional(),
    },
    handler: async ({ db }, a) => {
      const r = await listApplications(db, {
        q: a.query, lifecycle: a.lifecycle?.join(','), criticality: a.criticality?.join(','), hosting: a.hosting?.join(','),
        time_class: a.time_class?.join(','), personal_data: a.personal_data?.join(','),
        is_ai_system: a.ai_system === undefined ? undefined : String(a.ai_system) as any,
        nis2_critical: a.nis2_critical === undefined ? undefined : String(a.nis2_critical) as any,
        stale: a.stale_only ? 'true' : undefined, limit: a.limit ?? 50,
      });
      return { total: r.total, applications: r.items.map(compact) };
    },
  }),
  t({
    name: 'get_application', title: 'Applicatiedetails', scope: 'read',
    description: 'Get full details of one application by id or name (fuzzy), including owners, capabilities, interfaces/relations, components, initiatives and compliance fields.',
    input: { application: z.string().describe('Application id or name') },
    handler: async ({ db }, a) => {
      const app = await resolveApp(db, a.application);
      const { custom, tenant_id, ...rest } = app as any;
      return { ...rest, custom_fields: custom };
    },
  }),
  t({
    name: 'portfolio_summary', title: 'Portfolio-overzicht', scope: 'read',
    description: 'Key figures of the application portfolio: counts by lifecycle/criticality/hosting/TIME, average data quality, stale records, total annual cost, upcoming contract notice dates.',
    input: {},
    handler: async ({ db, actor }) => { const d = await dashboard(db, actor.userId); delete (d as any).recentActivity; return d; },
  }),
  t({
    name: 'find_duplicates', title: 'Dubbele applicaties', scope: 'read',
    description: 'Find likely duplicate applications (similar names) and capability overlap (several active applications supporting the same business capability) with savings potential.',
    input: {},
    handler: async ({ db }) => ({ duplicate_candidates: await duplicateCandidates(db), capability_overlap: await capabilityOverlap(db) }),
  }),
  t({
    name: 'compliance_report', title: 'Compliance-rapport', scope: 'read',
    description: 'Compliance view: BIO/NIS2 classification, GDPR (personal data & data processing agreements), EU AI Act register (AI systems and risk class), and open issues.',
    input: { focus: z.enum(['summary', 'bio', 'privacy', 'ai', 'issues']).optional() },
    handler: async ({ db }, a) => {
      const c = await compliance(db);
      const f = a.focus ?? 'summary';
      return f === 'summary' ? { summary: c.summary, issues: c.issues.slice(0, 50) } : { summary: c.summary, [f]: (c as any)[f] };
    },
  }),
  t({
    name: 'lifecycle_risks', title: 'Lifecycle-risico\'s', scope: 'read',
    description: 'Applications and technology components reaching end-of-life within 12 months, or on hold/retire on the technology radar.',
    input: {},
    handler: async ({ db }) => lifecycleRisks(db),
  }),
  t({
    name: 'contracts_expiring', title: 'Aflopende contracten', scope: 'read',
    description: 'Contracts whose notice date (end date minus notice period) falls within the given number of days.',
    input: { days: z.number().int().min(1).max(1095).optional().describe('Default 120') },
    handler: async ({ db }, a) => {
      const rows = await listEntities(db, 'contracts');
      const lim = Date.now() + (a.days ?? 120) * 864e5;
      return rows.filter((c: any) => c.notice_date && new Date(c.notice_date).getTime() <= lim && (!c.end_date || new Date(c.end_date).getTime() >= Date.now() - 864e5))
        .map((c: any) => ({ id: c.id, name: c.name, vendor: c.vendor_name, end_date: c.end_date, notice_date: c.notice_date, annual_cost: c.annual_cost, auto_renew: c.auto_renew, dpa_signed: c.dpa_signed }));
    },
  }),
  t({
    name: 'cost_overview', title: 'Kostenoverzicht', scope: 'read',
    description: 'Annual application cost by vendor, capability, organisational unit and TIME class, plus consolidation savings potential.',
    input: {},
    handler: async ({ db }) => costs(db),
  }),
  t({
    name: 'impact_analysis', title: 'Impactanalyse', scope: 'read',
    description: 'Which applications are affected (directly or transitively, up to 3 hops) if the given application changes or is retired.',
    input: { application: z.string().describe('Application id or name') },
    handler: async ({ db }, a) => { const app = await resolveApp(db, a.application); return { application: { id: app.id, name: app.name }, ...(await impactAnalysis(db, app.id)) }; },
  }),
  t({
    name: 'list_capabilities', title: 'Capabilities', scope: 'read',
    description: 'Business capability model (e.g. GEMMA reference components) with number of supporting applications.',
    input: {},
    handler: async ({ db }) => (await listEntities(db, 'capabilities')).map((c: any) => ({ id: c.id, code: c.code, name: c.name, parent_id: c.parent_id, applications: c.application_count })),
  }),
  t({
    name: 'list_vendors', title: 'Leveranciers', scope: 'read',
    description: 'Vendors with number of applications, contracts and annual application cost.',
    input: {},
    handler: async ({ db }) => (await listEntities(db, 'vendors')).map((v: any) => ({ id: v.id, name: v.name, applications: v.application_count, contracts: v.contract_count, annual_cost: v.application_cost })),
  }),
  t({
    name: 'list_initiatives', title: 'Initiatieven', scope: 'read',
    description: 'Portfolio initiatives/projects with status, timing, budget and impacted applications (roadmap).',
    input: {},
    handler: async ({ db }) => listEntities(db, 'initiatives'),
  }),
  t({
    name: 'data_quality_report', title: 'Datakwaliteit', scope: 'read',
    description: 'Applications with the lowest data quality and what is missing (owner, classification, verification...).',
    input: { limit: z.number().int().min(1).max(100).optional() },
    handler: async ({ db }, a) => {
      const r = await listApplications(db, { sort: 'quality', limit: a.limit ?? 20 });
      return r.items.map((x) => ({ id: x.id, name: x.name, quality: x.quality, missing: x.quality_missing }));
    },
  }),
  t({
    name: 'propose_application_change', title: 'Wijziging voorstellen', scope: 'write',
    description: 'Propose a change to an existing application. Does NOT change data directly: creates a change request that a human reviews and approves in IT Regieplatform.',
    input: {
      application: z.string().describe('Application id or name'),
      changes: z.object(Object.fromEntries(Object.entries(applicationFields).filter(([k]) => !['capability_ids', 'component_ids', 'custom'].includes(k)).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()]))).describe('Fields to change'),
      reason: z.string().max(2000).describe('Why this change is proposed (shown to the reviewer)'),
    },
    handler: async ({ db, actor, clientName }, a) => {
      const app = await resolveApp(db, a.application);
      const cr = await proposeChange(db, actor, { application_id: app.id, action: 'update', payload: a.changes, reason: a.reason }, clientName);
      return { status: 'pending_review', change_request_id: cr.id, application: app.name, message: 'Voorstel ingediend; een beheerder beoordeelt dit in IT Regieplatform.' };
    },
  }),
  t({
    name: 'propose_new_application', title: 'Nieuwe applicatie voorstellen', scope: 'write',
    description: 'Propose registering a new application. Creates a change request for human approval. Checks for similar existing applications first.',
    input: {
      application: z.object(Object.fromEntries(Object.entries(applicationFields).filter(([k]) => !['capability_ids', 'component_ids', 'custom'].includes(k)).map(([k, v]) => [k, k === 'name' ? v : (v as z.ZodTypeAny).optional()]))).describe('Application fields; name is required'),
      reason: z.string().max(2000),
    },
    handler: async ({ db, actor, clientName }, a) => {
      const similar = await findSimilar(db, (a.application as any).name);
      if (similar.some((s) => s.sim >= 0.8)) return { status: 'possible_duplicate', similar, message: 'Er bestaat al een (vrijwel) gelijknamige applicatie. Stel een wijziging voor op die applicatie.' };
      const cr = await proposeChange(db, actor, { action: 'create', payload: a.application, reason: a.reason }, clientName);
      return { status: 'pending_review', change_request_id: cr.id, similar };
    },
  }),
];

export const toolByName = new Map(TOOLS.map((t) => [t.name, t]));

export async function runTool(ctx: ToolCtx, name: string, args: unknown) {
  const tool = toolByName.get(name);
  if (!tool) throw notFound(`Onbekende tool ${name}`);
  if (tool.scope === 'write' && !ctx.actor.scopes.includes('write')) throw forbidden('Deze koppeling heeft alleen leesrechten (scope "read").');
  const parsed = z.object(tool.input).parse(args ?? {});
  return tool.handler(ctx, parsed as any);
}
