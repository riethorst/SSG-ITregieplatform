import { z } from 'zod';
import type { Db } from '../db/pool.js';
import type { Actor } from '../auth/session.js';
import { requireRole } from '../auth/session.js';
import { audit, diffObjects } from './audit.js';
import { conflict, notFound, badRequest } from '../lib/errors.js';
import { qualityScore, suggestTime, normaliseName } from './scoring.js';

const uuid = z.string().uuid();
const nullable = <T extends z.ZodTypeAny>(t: T) => t.nullable().optional();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Gebruik formaat JJJJ-MM-DD');

export const LIFECYCLES = ['idea', 'planned', 'development', 'production', 'phase_out', 'retired'] as const;
export const CRITICALITY = ['low', 'medium', 'high', 'critical'] as const;
export const HOSTING = ['saas', 'cloud', 'on_premise', 'hybrid'] as const;

export const applicationFields = {
  name: z.string().trim().min(1, 'Naam is verplicht').max(200),
  short_description: nullable(z.string().max(300)),
  description: nullable(z.string().max(10000)),
  lifecycle: z.enum(LIFECYCLES).optional(),
  criticality: nullable(z.enum(CRITICALITY)),
  hosting: nullable(z.enum(HOSTING)),
  vendor_id: nullable(uuid),
  contract_id: nullable(uuid),
  org_unit_id: nullable(uuid),
  business_owner_id: nullable(uuid),
  technical_owner_id: nullable(uuid),
  user_count: nullable(z.number().int().min(0).max(10_000_000)),
  annual_cost: nullable(z.number().min(0).max(1e12)),
  url: nullable(z.string().max(500)),
  version_label: nullable(z.string().max(100)),
  go_live_date: nullable(dateStr),
  end_of_life_date: nullable(dateStr),
  bio_level: nullable(z.enum(['bbn1', 'bbn2', 'bbn3'])),
  nis2_critical: z.boolean().optional(),
  personal_data: nullable(z.enum(['none', 'regular', 'special'])),
  dpa_status: nullable(z.enum(['yes', 'no', 'na'])),
  is_ai_system: z.boolean().optional(),
  ai_risk_class: nullable(z.enum(['minimal', 'limited', 'high', 'prohibited'])),
  ai_purpose: nullable(z.string().max(2000)),
  time_class: nullable(z.enum(['tolerate', 'invest', 'migrate', 'eliminate'])),
  business_fit: nullable(z.number().int().min(1).max(5)),
  technical_fit: nullable(z.number().int().min(1).max(5)),
  time_rationale: nullable(z.string().max(2000)),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  custom: z.record(z.string(), z.any()).optional(),
  capability_ids: z.array(uuid).max(50).optional(),
  component_ids: z.array(uuid).max(100).optional(),
};
export const createApplicationSchema = z.object(applicationFields);
export const updateApplicationSchema = z.object(applicationFields).partial().extend({ version: z.number().int().optional() });
export type ApplicationInput = z.infer<typeof createApplicationSchema>;

const COLUMNS = Object.keys(applicationFields).filter((k) => k !== 'capability_ids' && k !== 'component_ids');

const SELECT = `
  SELECT a.*, v.name AS vendor_name, o.name AS org_unit_name,
         bo.name AS business_owner_name, bo.email AS business_owner_email,
         tow.name AS technical_owner_name, tow.email AS technical_owner_email,
         c.name AS contract_name, c.end_date AS contract_end_date,
         coalesce((SELECT json_agg(json_build_object('id', cap.id, 'name', cap.name, 'code', cap.code) ORDER BY cap.name)
                    FROM application_capabilities ac JOIN capabilities cap ON cap.id = ac.capability_id
                   WHERE ac.application_id = a.id), '[]') AS capabilities,
         (SELECT count(*) FROM relations r WHERE r.source_id = a.id OR r.target_id = a.id)::int AS relation_count
    FROM applications a
    LEFT JOIN vendors v ON v.id = a.vendor_id
    LEFT JOIN org_units o ON o.id = a.org_unit_id
    LEFT JOIN users bo ON bo.id = a.business_owner_id
    LEFT JOIN users tow ON tow.id = a.technical_owner_id
    LEFT JOIN contracts c ON c.id = a.contract_id`;

export function decorate(row: any) {
  const q = qualityScore({ ...row, capability_count: row.capabilities?.length ?? 0 });
  return { ...row, quality: q.score, quality_missing: q.missing, time_suggestion: suggestTime(row.business_fit, row.technical_fit) };
}

export const listQuerySchema = z.object({
  q: z.string().max(200).optional(),
  lifecycle: z.string().optional(),
  criticality: z.string().optional(),
  hosting: z.string().optional(),
  time_class: z.string().optional(),
  vendor_id: uuid.optional(),
  capability_id: uuid.optional(),
  org_unit_id: uuid.optional(),
  owner_id: uuid.optional(),
  personal_data: z.string().optional(),
  is_ai_system: z.enum(['true', 'false']).optional(),
  nis2_critical: z.enum(['true', 'false']).optional(),
  tag: z.string().optional(),
  quality_below: z.coerce.number().optional(),
  stale: z.enum(['true']).optional(),
  deleted: z.enum(['true']).optional(),
  sort: z.enum(['name', 'updated_at', 'annual_cost', 'quality', 'criticality', 'lifecycle']).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

function multi(v?: string) { return v ? v.split(',').filter(Boolean) : null; }

export async function listApplications(db: Db, q: ListQuery) {
  const where: string[] = [q.deleted ? 'a.deleted_at IS NOT NULL' : 'a.deleted_at IS NULL'];
  const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace('$?', `$${p.length}`)); };
  if (q.q) {
    p.push(`%${q.q}%`); const i = p.length; p.push(q.q);
    where.push(`(a.name ILIKE $${i} OR a.short_description ILIKE $${i} OR a.description ILIKE $${i} OR v.name ILIKE $${i}
      OR similarity(a.name, $${i + 1}) > 0.35 OR EXISTS (SELECT 1 FROM unnest(a.tags) t WHERE t ILIKE $${i}))`);
  }
  const m = (col: string, v?: string) => { const arr = multi(v); if (arr) add(`a.${col} = ANY($?)`, arr); };
  m('lifecycle', q.lifecycle); m('criticality', q.criticality); m('hosting', q.hosting); m('time_class', q.time_class); m('personal_data', q.personal_data);
  if (q.vendor_id) add('a.vendor_id = $?', q.vendor_id);
  if (q.org_unit_id) add('a.org_unit_id = $?', q.org_unit_id);
  if (q.owner_id) { p.push(q.owner_id); where.push(`(a.business_owner_id = $${p.length} OR a.technical_owner_id = $${p.length})`); }
  if (q.capability_id) add('EXISTS (SELECT 1 FROM application_capabilities ac WHERE ac.application_id = a.id AND ac.capability_id = $?)', q.capability_id);
  if (q.is_ai_system) add('a.is_ai_system = $?', q.is_ai_system === 'true');
  if (q.nis2_critical) add('a.nis2_critical = $?', q.nis2_critical === 'true');
  if (q.tag) add('$? = ANY(a.tags)', q.tag);
  if (q.stale) where.push(`(a.last_verified_at IS NULL OR a.last_verified_at < now() - interval '180 days') AND a.lifecycle <> 'retired'`);
  const dir = q.dir === 'desc' ? 'DESC' : 'ASC';
  const sortSql = q.sort === 'updated_at' ? `a.updated_at ${dir}` : q.sort === 'annual_cost' ? `a.annual_cost ${dir} NULLS LAST`
    : q.sort === 'criticality' ? `array_position(ARRAY['critical','high','medium','low'], a.criticality) ${dir} NULLS LAST`
    : q.sort === 'lifecycle' ? `array_position(ARRAY['idea','planned','development','production','phase_out','retired'], a.lifecycle) ${dir}`
    : `lower(a.name) ${dir}`;
  const sql = `${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${sortSql}`;
  const rows = (await db.query(sql, p)).rows.map(decorate);
  let out = rows;
  if (q.quality_below !== undefined) out = out.filter((r) => r.quality < q.quality_below!);
  if (q.sort === 'quality') out.sort((a, b) => (a.quality - b.quality) * (dir === 'DESC' ? -1 : 1));
  const total = out.length;
  const offset = q.offset ?? 0, limit = q.limit ?? 500;
  return { total, items: out.slice(offset, offset + limit) };
}

export async function getApplication(db: Db, id: string) {
  const r = await db.query(`${SELECT} WHERE a.id = $1`, [id]);
  if (!r.rowCount) throw notFound('Applicatie niet gevonden');
  const app = decorate(r.rows[0]);
  const [rels, comps, inits, crs] = await Promise.all([
    db.query(`SELECT r.*, s.name AS source_name, t.name AS target_name FROM relations r
               JOIN applications s ON s.id = r.source_id JOIN applications t ON t.id = r.target_id
              WHERE (r.source_id = $1 OR r.target_id = $1) AND s.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY s.name, t.name`, [id]),
    db.query(`SELECT c.* FROM application_components ac JOIN components c ON c.id = ac.component_id WHERE ac.application_id = $1 ORDER BY c.name`, [id]),
    db.query(`SELECT i.id, i.name, i.status, i.start_date, i.end_date, ia.impact FROM initiative_applications ia
               JOIN initiatives i ON i.id = ia.initiative_id WHERE ia.application_id = $1 ORDER BY i.start_date NULLS LAST`, [id]),
    db.query(`SELECT id, status, source, reason, created_at FROM change_requests WHERE application_id = $1 AND status = 'pending'`, [id]),
  ]);
  return { ...app, relations: rels.rows, components: comps.rows, initiatives: inits.rows, pending_changes: crs.rows };
}

async function setLinks(db: Db, appId: string, input: { capability_ids?: string[]; component_ids?: string[] }) {
  if (input.capability_ids) {
    await db.query('DELETE FROM application_capabilities WHERE application_id = $1', [appId]);
    for (const c of new Set(input.capability_ids)) {
      await db.query(`INSERT INTO application_capabilities(tenant_id, application_id, capability_id)
                      VALUES (current_setting('app.tenant_id')::uuid, $1, $2)`, [appId, c]);
    }
  }
  if (input.component_ids) {
    await db.query('DELETE FROM application_components WHERE application_id = $1', [appId]);
    for (const c of new Set(input.component_ids)) {
      await db.query(`INSERT INTO application_components(tenant_id, application_id, component_id)
                      VALUES (current_setting('app.tenant_id')::uuid, $1, $2)`, [appId, c]);
    }
  }
}

/** Validates referenced ids exist in this tenant (RLS makes foreign tenants invisible). */
async function checkRefs(db: Db, input: Partial<ApplicationInput>) {
  const checks: [string, string | null | undefined][] = [
    ['vendors', input.vendor_id], ['contracts', input.contract_id], ['org_units', input.org_unit_id],
  ];
  for (const [t, id] of checks) {
    if (id && !(await db.query(`SELECT 1 FROM ${t} WHERE id = $1`, [id])).rowCount) throw badRequest(`Onbekende verwijzing (${t})`);
  }
  for (const uid of [input.business_owner_id, input.technical_owner_id]) {
    if (uid && !(await db.query(`SELECT 1 FROM users u WHERE u.id = $1`, [uid])).rowCount) throw badRequest('Onbekende eigenaar');
  }
}

export async function createApplication(db: Db, actor: Actor, input: ApplicationInput) {
  requireRole(actor, 'editor');
  await checkRefs(db, input);
  const cols = COLUMNS.filter((c) => (input as any)[c] !== undefined);
  const vals = cols.map((c) => { const v = (input as any)[c]; return c === 'custom' ? JSON.stringify(v) : v; });
  const r = await db.query(
    `INSERT INTO applications(tenant_id, created_by, ${cols.join(',')})
     VALUES (current_setting('app.tenant_id')::uuid, $1, ${cols.map((_, i) => `$${i + 2}`).join(',')}) RETURNING id`,
    [actor.userId, ...vals]);
  const id = r.rows[0].id;
  await setLinks(db, id, input);
  await audit(db, actor, { action: 'create', entityType: 'application', entityId: id, summary: `Applicatie "${input.name}" aangemaakt` });
  return getApplication(db, id);
}

export async function updateApplication(db: Db, actor: Actor, id: string, input: z.infer<typeof updateApplicationSchema>) {
  requireRole(actor, 'editor');
  const before = (await db.query('SELECT * FROM applications WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id])).rows[0];
  if (!before) throw notFound('Applicatie niet gevonden');
  if (input.version !== undefined && input.version !== before.version) {
    throw conflict('VERSION_CONFLICT', 'Iemand anders heeft deze applicatie intussen gewijzigd. Herlaad om de laatste versie te zien.', { current: before.version });
  }
  await checkRefs(db, input);
  const cols = COLUMNS.filter((c) => (input as any)[c] !== undefined);
  if (cols.length) {
    const vals = cols.map((c) => { const v = (input as any)[c]; return c === 'custom' ? JSON.stringify({ ...before.custom, ...v }) : v; });
    await db.query(
      `UPDATE applications SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, version = version + 1, updated_at = now() WHERE id = $1`,
      [id, ...vals]);
  }
  await setLinks(db, id, input);
  if (!cols.length && (input.capability_ids || input.component_ids)) {
    await db.query('UPDATE applications SET version = version + 1, updated_at = now() WHERE id = $1', [id]);
  }
  const d = diffObjects(before, input as any, cols);
  if (input.capability_ids) d.capabilities = { from: null, to: input.capability_ids.length + ' gekoppeld' };
  if (Object.keys(d).length) {
    await audit(db, actor, { action: 'update', entityType: 'application', entityId: id, summary: `Applicatie "${before.name}" gewijzigd (${Object.keys(d).join(', ')})`, diff: d });
  }
  return getApplication(db, id);
}

export async function deleteApplication(db: Db, actor: Actor, id: string) {
  requireRole(actor, 'editor');
  const r = await db.query(`UPDATE applications SET deleted_at = now(), version = version + 1 WHERE id = $1 AND deleted_at IS NULL RETURNING name`, [id]);
  if (!r.rowCount) throw notFound('Applicatie niet gevonden');
  await audit(db, actor, { action: 'delete', entityType: 'application', entityId: id, summary: `Applicatie "${r.rows[0].name}" verwijderd` });
  return { ok: true };
}

export async function restoreApplication(db: Db, actor: Actor, id: string) {
  requireRole(actor, 'editor');
  const r = await db.query(`UPDATE applications SET deleted_at = NULL, version = version + 1 WHERE id = $1 AND deleted_at IS NOT NULL RETURNING name`, [id]);
  if (!r.rowCount) throw notFound('Applicatie niet gevonden');
  await audit(db, actor, { action: 'restore', entityType: 'application', entityId: id, summary: `Applicatie "${r.rows[0].name}" hersteld` });
  return getApplication(db, id);
}

export async function verifyApplication(db: Db, actor: Actor, id: string) {
  requireRole(actor, 'editor');
  const r = await db.query(`UPDATE applications SET last_verified_at = now(), last_verified_by = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING name`, [id, actor.userId]);
  if (!r.rowCount) throw notFound('Applicatie niet gevonden');
  await db.query(`UPDATE tasks SET status = 'done', completed_at = now() WHERE application_id = $1 AND type = 'verify' AND status = 'open'`, [id]);
  await audit(db, actor, { action: 'verify', entityType: 'application', entityId: id, summary: `Applicatie "${r.rows[0].name}" geverifieerd` });
  return getApplication(db, id);
}

export async function bulkUpdate(db: Db, actor: Actor, ids: string[], patch: Record<string, unknown>) {
  requireRole(actor, 'editor');
  const allowed = ['lifecycle', 'criticality', 'hosting', 'vendor_id', 'org_unit_id', 'business_owner_id', 'technical_owner_id', 'time_class', 'bio_level', 'personal_data'];
  const parsed = updateApplicationSchema.pick(Object.fromEntries(allowed.map((k) => [k, true])) as any).parse(patch);
  let n = 0;
  for (const id of ids) { await updateApplication(db, actor, id, parsed as any); n++; }
  return { updated: n };
}

/** Similar names for "Did you mean...?" and duplicate checks. */
export async function findSimilar(db: Db, name: string, excludeId?: string) {
  const norm = normaliseName(name);
  const r = await db.query(
    `SELECT id, name, lifecycle, similarity(name, $1) AS sim FROM applications
      WHERE deleted_at IS NULL AND ($2::uuid IS NULL OR id <> $2) AND (similarity(name, $1) > 0.45 OR lower(name) = lower($1))
      ORDER BY sim DESC LIMIT 5`, [name, excludeId ?? null]);
  const all = norm.length >= 3 ? (await db.query(`SELECT id, name, lifecycle FROM applications WHERE deleted_at IS NULL AND ($1::uuid IS NULL OR id <> $1)`, [excludeId ?? null])).rows
    .filter((a) => normaliseName(a.name) === norm) : [];
  const map = new Map<string, any>();
  for (const a of [...all.map((a) => ({ ...a, sim: 1 })), ...r.rows]) if (!map.has(a.id)) map.set(a.id, { ...a, sim: Number(a.sim) });
  return [...map.values()].slice(0, 5);
}
