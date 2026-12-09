import { z } from 'zod';
import type { Db } from '../db/pool.js';
import type { Actor, Role } from '../auth/session.js';
import { requireRole } from '../auth/session.js';
import { audit, diffObjects } from './audit.js';
import { notFound, badRequest } from '../lib/errors.js';

const uuid = z.string().uuid();
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullable().optional();
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

interface EntityDef {
  table: string;
  label: string; // audit label (NL)
  schema: z.ZodObject<any>;
  select: string; // SELECT ... FROM table alias x (no WHERE)
  order: string;
  minRole: Role;
  links?: { field: string; table: string; fk: string; other: string; extra?: string }[];
  /** foreign ids to verify (table name per field) */
  refs?: Record<string, string>;
}

export const ENTITIES: Record<string, EntityDef> = {
  vendors: {
    table: 'vendors', label: 'Leverancier', minRole: 'editor',
    schema: z.object({
      name: z.string().trim().min(1).max(200), website: opt(z.string().max(300)), contact_name: opt(z.string().max(200)),
      contact_email: opt(z.string().max(200)), notes: opt(z.string().max(5000)),
    }),
    select: `SELECT x.*, (SELECT count(*) FROM applications a WHERE a.vendor_id = x.id AND a.deleted_at IS NULL)::int AS application_count,
              (SELECT coalesce(sum(a.annual_cost),0) FROM applications a WHERE a.vendor_id = x.id AND a.deleted_at IS NULL) AS application_cost,
              (SELECT count(*) FROM contracts c WHERE c.vendor_id = x.id)::int AS contract_count
             FROM vendors x`,
    order: 'lower(x.name)',
  },
  contracts: {
    table: 'contracts', label: 'Contract', minRole: 'editor', refs: { vendor_id: 'vendors' },
    schema: z.object({
      name: z.string().trim().min(1).max(200), vendor_id: opt(uuid), reference: opt(z.string().max(100)),
      start_date: opt(dateStr), end_date: opt(dateStr), notice_months: z.number().int().min(0).max(60).optional(),
      annual_cost: opt(z.number().min(0)), auto_renew: z.boolean().optional(), dpa_signed: z.boolean().optional(), notes: opt(z.string().max(5000)),
    }),
    select: `SELECT x.*, v.name AS vendor_name,
              CASE WHEN x.end_date IS NULL THEN NULL ELSE (x.end_date - make_interval(months => x.notice_months))::date END AS notice_date,
              (SELECT count(*) FROM applications a WHERE a.contract_id = x.id AND a.deleted_at IS NULL)::int AS application_count
             FROM contracts x LEFT JOIN vendors v ON v.id = x.vendor_id`,
    order: 'x.end_date NULLS LAST, lower(x.name)',
  },
  components: {
    table: 'components', label: 'Component', minRole: 'editor', refs: { vendor_id: 'vendors' },
    schema: z.object({
      name: z.string().trim().min(1).max(200),
      category: z.enum(['database', 'os', 'framework', 'platform', 'middleware', 'language', 'infrastructure', 'other']).optional(),
      version_label: opt(z.string().max(100)), vendor_id: opt(uuid),
      radar: z.enum(['adopt', 'trial', 'assess', 'hold', 'retire']).optional(), end_of_life_date: opt(dateStr), notes: opt(z.string().max(5000)),
    }),
    select: `SELECT x.*, v.name AS vendor_name,
              (SELECT count(*) FROM application_components ac JOIN applications a ON a.id = ac.application_id
                WHERE ac.component_id = x.id AND a.deleted_at IS NULL)::int AS application_count
             FROM components x LEFT JOIN vendors v ON v.id = x.vendor_id`,
    order: 'lower(x.name)',
  },
  capabilities: {
    table: 'capabilities', label: 'Capability', minRole: 'editor', refs: { parent_id: 'capabilities' },
    schema: z.object({
      name: z.string().trim().min(1).max(200), code: opt(z.string().max(30)), description: opt(z.string().max(3000)),
      parent_id: opt(uuid), sort: z.number().int().optional(),
    }),
    select: `SELECT x.*, (SELECT count(*) FROM application_capabilities ac JOIN applications a ON a.id = ac.application_id
                WHERE ac.capability_id = x.id AND a.deleted_at IS NULL AND a.lifecycle <> 'retired')::int AS application_count
             FROM capabilities x`,
    order: 'x.sort, x.code NULLS LAST, lower(x.name)',
  },
  org_units: {
    table: 'org_units', label: 'Organisatie-eenheid', minRole: 'editor', refs: { parent_id: 'org_units' },
    schema: z.object({ name: z.string().trim().min(1).max(200), parent_id: opt(uuid) }),
    select: `SELECT x.*, (SELECT count(*) FROM applications a WHERE a.org_unit_id = x.id AND a.deleted_at IS NULL)::int AS application_count FROM org_units x`,
    order: 'lower(x.name)',
  },
  relations: {
    table: 'relations', label: 'Koppeling', minRole: 'editor', refs: { source_id: 'applications', target_id: 'applications' },
    schema: z.object({
      source_id: uuid, target_id: uuid, type: z.enum(['interface', 'data_flow', 'depends_on']).optional(),
      protocol: opt(z.string().max(100)), data_objects: opt(z.string().max(1000)), description: opt(z.string().max(2000)),
    }),
    select: `SELECT x.*, s.name AS source_name, t.name AS target_name FROM relations x
               JOIN applications s ON s.id = x.source_id JOIN applications t ON t.id = x.target_id`,
    order: 'lower(s.name), lower(t.name)',
  },
  custom_fields: {
    table: 'custom_field_defs', label: 'Vrij veld', minRole: 'admin',
    schema: z.object({
      key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Alleen kleine letters, cijfers en _'), label: z.string().trim().min(1).max(100),
      type: z.enum(['text', 'number', 'date', 'select', 'boolean']), options: z.array(z.string().max(100)).max(50).optional(), sort: z.number().int().optional(),
    }),
    select: `SELECT x.* FROM custom_field_defs x`,
    order: 'x.sort, lower(x.label)',
  },
  initiatives: {
    table: 'initiatives', label: 'Initiatief', minRole: 'editor',
    schema: z.object({
      name: z.string().trim().min(1).max(200), description: opt(z.string().max(5000)),
      status: z.enum(['proposed', 'approved', 'in_progress', 'done', 'cancelled']).optional(),
      start_date: opt(dateStr), end_date: opt(dateStr), budget: opt(z.number().min(0)), owner_id: opt(uuid),
      applications: z.array(z.object({ application_id: uuid, impact: z.enum(['introduce', 'change', 'migrate', 'retire']) })).max(200).optional(),
    }),
    select: `SELECT x.*, u.name AS owner_name,
              coalesce((SELECT json_agg(json_build_object('application_id', a.id, 'name', a.name, 'impact', ia.impact, 'lifecycle', a.lifecycle) ORDER BY a.name)
                FROM initiative_applications ia JOIN applications a ON a.id = ia.application_id WHERE ia.initiative_id = x.id AND a.deleted_at IS NULL), '[]') AS applications
             FROM initiatives x LEFT JOIN users u ON u.id = x.owner_id`,
    order: 'x.start_date NULLS LAST, lower(x.name)',
  },
};

export function entityDef(kind: string): EntityDef {
  const d = ENTITIES[kind];
  if (!d) throw notFound('Onbekend type');
  return d;
}

const NON_COLUMNS = new Set(['applications']);

async function checkRefs(db: Db, def: EntityDef, input: any) {
  for (const [field, table] of Object.entries(def.refs ?? {})) {
    const id = input[field];
    if (id && !(await db.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id])).rowCount) throw badRequest(`Onbekende verwijzing (${field})`);
  }
  if (def.table === 'relations' && input.source_id && input.source_id === input.target_id) throw badRequest('Een applicatie kan niet met zichzelf gekoppeld worden');
}

async function setInitiativeApps(db: Db, id: string, apps?: { application_id: string; impact: string }[]) {
  if (!apps) return;
  await db.query('DELETE FROM initiative_applications WHERE initiative_id = $1', [id]);
  for (const a of apps) {
    await db.query(`INSERT INTO initiative_applications(tenant_id, initiative_id, application_id, impact)
                    VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3) ON CONFLICT DO NOTHING`, [id, a.application_id, a.impact]);
  }
}

export async function listEntities(db: Db, kind: string, q?: string) {
  const def = entityDef(kind);
  const p: unknown[] = [];
  let where = '';
  if (q) { p.push(`%${q}%`); where = ` WHERE ${def.table === 'relations' ? '(s.name ILIKE $1 OR t.name ILIKE $1)' : 'x.' + (def.table === 'custom_field_defs' ? 'label' : 'name') + ' ILIKE $1'}`; }
  return (await db.query(`${def.select}${where} ORDER BY ${def.order}`, p)).rows;
}

export async function getEntity(db: Db, kind: string, id: string) {
  const def = entityDef(kind);
  const r = await db.query(`${def.select} WHERE x.id = $1`, [id]);
  if (!r.rowCount) throw notFound(`${def.label} niet gevonden`);
  return r.rows[0];
}

export async function createEntity(db: Db, actor: Actor, kind: string, raw: unknown) {
  const def = entityDef(kind);
  requireRole(actor, def.minRole);
  const input = def.schema.parse(raw) as any;
  await checkRefs(db, def, input);
  const cols = Object.keys(input).filter((k) => input[k] !== undefined && !NON_COLUMNS.has(k));
  const r = await db.query(
    `INSERT INTO ${def.table}(tenant_id, ${cols.join(',')}) VALUES (current_setting('app.tenant_id')::uuid, ${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`,
    cols.map((c) => input[c]));
  const id = r.rows[0].id;
  if (kind === 'initiatives') await setInitiativeApps(db, id, input.applications);
  await audit(db, actor, { action: 'create', entityType: kind, entityId: id, summary: `${def.label} "${input.name ?? input.label ?? ''}" aangemaakt` });
  return getEntity(db, kind, id);
}

export async function updateEntity(db: Db, actor: Actor, kind: string, id: string, raw: unknown) {
  const def = entityDef(kind);
  requireRole(actor, def.minRole);
  const input = def.schema.partial().parse(raw) as any;
  await checkRefs(db, def, input);
  const before = (await db.query(`SELECT * FROM ${def.table} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!before) throw notFound(`${def.label} niet gevonden`);
  const cols = Object.keys(input).filter((k) => input[k] !== undefined && !NON_COLUMNS.has(k));
  const hasUpdatedAt = 'updated_at' in before;
  if (cols.length) {
    await db.query(`UPDATE ${def.table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}${hasUpdatedAt ? ', updated_at = now()' : ''} WHERE id = $1`,
      [id, ...cols.map((c) => input[c])]);
  }
  if (kind === 'initiatives') await setInitiativeApps(db, id, input.applications);
  const d = diffObjects(before, input, cols);
  await audit(db, actor, { action: 'update', entityType: kind, entityId: id, summary: `${def.label} "${before.name ?? before.label ?? ''}" gewijzigd`, diff: d });
  return getEntity(db, kind, id);
}

export async function deleteEntity(db: Db, actor: Actor, kind: string, id: string) {
  const def = entityDef(kind);
  requireRole(actor, def.minRole);
  const r = await db.query(`DELETE FROM ${def.table} WHERE id = $1 RETURNING *`, [id]);
  if (!r.rowCount) throw notFound(`${def.label} niet gevonden`);
  const row = r.rows[0];
  await audit(db, actor, { action: 'delete', entityType: kind, entityId: id, summary: `${def.label} "${row.name ?? row.label ?? ''}" verwijderd` });
  return { ok: true };
}
