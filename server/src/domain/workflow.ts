import { z } from 'zod';
import type { Db } from '../db/pool.js';
import type { Actor } from '../auth/session.js';
import { requireRole } from '../auth/session.js';
import { audit } from './audit.js';
import { badRequest, notFound } from '../lib/errors.js';
import { createApplication, updateApplication, createApplicationSchema, updateApplicationSchema } from './applications.js';

// ---------------- Verification campaigns & tasks ----------------
export const campaignSchema = z.object({
  name: z.string().trim().min(1).max(200),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  scope: z.enum(['all', 'stale', 'critical']).default('all'),
});

export async function createCampaign(db: Db, actor: Actor, raw: unknown) {
  requireRole(actor, 'admin');
  const input = campaignSchema.parse(raw);
  const c = (await db.query(`INSERT INTO campaigns(tenant_id, name, due_date, created_by) VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3) RETURNING *`,
    [input.name, input.due_date ?? null, actor.userId])).rows[0];
  const scopeSql = input.scope === 'stale' ? `AND (last_verified_at IS NULL OR last_verified_at < now() - interval '180 days')`
    : input.scope === 'critical' ? `AND (criticality IN ('high','critical') OR nis2_critical)` : '';
  const apps = (await db.query(`SELECT id, name, business_owner_id, technical_owner_id FROM applications
      WHERE deleted_at IS NULL AND lifecycle <> 'retired' ${scopeSql}`)).rows;
  let assigned = 0, unassigned = 0;
  for (const a of apps) {
    const assignee = a.business_owner_id ?? a.technical_owner_id;
    if (assignee) assigned++; else unassigned++;
    await db.query(`INSERT INTO tasks(tenant_id, campaign_id, type, application_id, assignee_id, title, due_date)
      VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3, $4, $5, $6)`,
      [c.id, assignee ? 'verify' : 'assign_owner', a.id, assignee ?? actor.userId,
       assignee ? `Controleer "${a.name}"` : `Wijs een eigenaar toe aan "${a.name}"`, input.due_date ?? null]);
  }
  await audit(db, actor, { action: 'create', entityType: 'campaign', entityId: c.id, summary: `Verificatiecampagne "${c.name}" gestart (${apps.length} applicaties)` });
  return { ...c, tasks: apps.length, assigned, unassigned };
}

export async function listCampaigns(db: Db) {
  return (await db.query(`SELECT c.*, u.name AS created_by_name,
      count(t.*)::int AS total, count(t.*) FILTER (WHERE t.status = 'done')::int AS done
      FROM campaigns c LEFT JOIN tasks t ON t.campaign_id = c.id LEFT JOIN users u ON u.id = c.created_by
      GROUP BY c.id, u.name ORDER BY c.created_at DESC`)).rows;
}

export async function closeCampaign(db: Db, actor: Actor, id: string) {
  requireRole(actor, 'admin');
  const r = await db.query(`UPDATE campaigns SET status = 'closed' WHERE id = $1 RETURNING name`, [id]);
  if (!r.rowCount) throw notFound();
  await db.query(`UPDATE tasks SET status = 'dismissed' WHERE campaign_id = $1 AND status = 'open'`, [id]);
  await audit(db, actor, { action: 'close', entityType: 'campaign', entityId: id, summary: `Campagne "${r.rows[0].name}" afgesloten` });
  return { ok: true };
}

export async function listTasks(db: Db, actor: Actor, filter: { mine?: boolean; status?: string }) {
  const p: unknown[] = []; const w: string[] = [];
  if (filter.mine !== false) { p.push(actor.userId); w.push(`t.assignee_id = $${p.length}`); }
  if (filter.status) { p.push(filter.status); w.push(`t.status = $${p.length}`); }
  return (await db.query(`SELECT t.*, a.name AS application_name, a.lifecycle, a.criticality, a.short_description, a.last_verified_at,
      a.version AS application_version, u.name AS assignee_name, c.name AS campaign_name
      FROM tasks t LEFT JOIN applications a ON a.id = t.application_id LEFT JOIN users u ON u.id = t.assignee_id
      LEFT JOIN campaigns c ON c.id = t.campaign_id
      ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY t.status, t.due_date NULLS LAST, t.created_at LIMIT 500`, p)).rows;
}

export async function setTaskStatus(db: Db, actor: Actor, id: string, status: 'done' | 'dismissed' | 'open') {
  requireRole(actor, 'viewer');
  const t = (await db.query('SELECT * FROM tasks WHERE id = $1', [id])).rows[0];
  if (!t) throw notFound('Taak niet gevonden');
  if (t.assignee_id !== actor.userId) requireRole(actor, 'admin');
  await db.query(`UPDATE tasks SET status = $2, completed_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END WHERE id = $1`, [id, status]);
  return { ok: true };
}

// ---------------- Change requests (governed AI/MCP writes) ----------------
export const changeRequestSchema = z.object({
  application_id: z.string().uuid().nullable().optional(),
  action: z.enum(['create', 'update']),
  payload: z.record(z.string(), z.any()),
  reason: z.string().max(2000).optional(),
});

export async function proposeChange(db: Db, actor: Actor, raw: unknown, clientName?: string) {
  requireRole(actor, 'viewer');
  const input = changeRequestSchema.parse(raw);
  // Validate the payload now so reviewers only see applicable proposals.
  if (input.action === 'create') createApplicationSchema.parse(input.payload);
  else {
    if (!input.application_id) throw badRequest('application_id is verplicht bij update');
    updateApplicationSchema.parse(input.payload);
    if (!(await db.query('SELECT 1 FROM applications WHERE id = $1 AND deleted_at IS NULL', [input.application_id])).rowCount) throw notFound('Applicatie niet gevonden');
  }
  const source = actor.channel === 'ui' ? 'ui' : actor.channel;
  const cr = (await db.query(`INSERT INTO change_requests(tenant_id, application_id, action, payload, reason, source, requested_by, client_name)
     VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [input.application_id ?? null, input.action, JSON.stringify(input.payload), input.reason ?? null, source, actor.userId, clientName ?? null])).rows[0];
  await audit(db, actor, { action: 'propose', entityType: 'change_request', entityId: cr.id, summary: `Wijzigingsvoorstel ingediend via ${source}${clientName ? ` (${clientName})` : ''}` });
  return cr;
}

export async function listChangeRequests(db: Db, status?: string) {
  return (await db.query(`SELECT cr.*, a.name AS application_name, u.name AS requested_by_name, d.name AS decided_by_name,
      row_to_json(a.*) AS current
      FROM change_requests cr LEFT JOIN applications a ON a.id = cr.application_id
      LEFT JOIN users u ON u.id = cr.requested_by LEFT JOIN users d ON d.id = cr.decided_by
      ${status ? 'WHERE cr.status = $1' : ''} ORDER BY cr.created_at DESC LIMIT 300`, status ? [status] : [])).rows;
}

export async function decideChange(db: Db, actor: Actor, id: string, decision: 'approve' | 'reject', note?: string) {
  requireRole(actor, 'editor');
  if (actor.channel !== 'ui' && actor.channel !== 'api') throw badRequest('Wijzigingsvoorstellen worden door een mens beoordeeld in de applicatie');
  const cr = (await db.query(`SELECT * FROM change_requests WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!cr) throw notFound('Voorstel niet gevonden');
  if (cr.status !== 'pending') throw badRequest('Dit voorstel is al beoordeeld');
  let applicationId = cr.application_id;
  if (decision === 'approve') {
    const humanActor = { ...actor, label: `${actor.label} (akkoord op voorstel)` };
    if (cr.action === 'create') applicationId = (await createApplication(db, humanActor, createApplicationSchema.parse(cr.payload))).id;
    else await updateApplication(db, humanActor, cr.application_id, updateApplicationSchema.parse({ ...cr.payload, version: undefined }));
  }
  await db.query(`UPDATE change_requests SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4, application_id = $5 WHERE id = $1`,
    [id, decision === 'approve' ? 'approved' : 'rejected', actor.userId, note ?? null, applicationId]);
  await audit(db, actor, { action: decision, entityType: 'change_request', entityId: id, summary: `Wijzigingsvoorstel ${decision === 'approve' ? 'goedgekeurd' : 'afgewezen'}` });
  return { ok: true, application_id: applicationId };
}

// ---------------- CES ----------------
export const cesSchema = z.object({ task_key: z.string().min(1).max(60), score: z.number().int().min(1).max(10), comment: z.string().max(1000).optional() });
export async function submitCes(db: Db, actor: Actor, raw: unknown) {
  const i = cesSchema.parse(raw);
  await db.query(`INSERT INTO ces_responses(tenant_id, user_id, task_key, score, comment) VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3, $4)`,
    [actor.userId, i.task_key, i.score, i.comment ?? null]);
  return { ok: true };
}
export async function cesReport(db: Db) {
  return (await db.query(`SELECT task_key, round(avg(score)::numeric, 2)::float AS avg, count(*)::int AS n,
      count(*) FILTER (WHERE score >= 9)::int AS promoters, min(created_at) AS first, max(created_at) AS last
      FROM ces_responses GROUP BY task_key ORDER BY task_key`)).rows;
}
export async function cesDue(db: Db, actor: Actor, taskKey: string) {
  const r = await db.query(`SELECT 1 FROM ces_responses WHERE user_id = $1 AND task_key = $2 AND created_at > now() - interval '14 days'`, [actor.userId, taskKey]);
  return { due: !r.rowCount };
}

export async function auditLog(db: Db, q: { entity_id?: string; limit?: number; before?: number; channel?: string }) {
  const p: unknown[] = []; const w: string[] = [];
  if (q.entity_id) { p.push(q.entity_id); w.push(`entity_id = $${p.length}`); }
  if (q.before) { p.push(q.before); w.push(`id < $${p.length}`); }
  if (q.channel) { p.push(q.channel); w.push(`channel = $${p.length}`); }
  p.push(Math.min(q.limit ?? 100, 500));
  return (await db.query(`SELECT * FROM audit_log ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id DESC LIMIT $${p.length}`, p)).rows;
}
