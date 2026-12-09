import type { Db } from '../db/pool.js';
import { decorate } from './applications.js';
import { normaliseName } from './scoring.js';

const APP_SELECT = `SELECT a.*, v.name AS vendor_name,
  coalesce((SELECT json_agg(json_build_object('id', cap.id, 'name', cap.name)) FROM application_capabilities ac
            JOIN capabilities cap ON cap.id = ac.capability_id WHERE ac.application_id = a.id), '[]') AS capabilities,
  bo.name AS business_owner_name, tow.name AS technical_owner_name
  FROM applications a LEFT JOIN vendors v ON v.id = a.vendor_id
  LEFT JOIN users bo ON bo.id = a.business_owner_id LEFT JOIN users tow ON tow.id = a.technical_owner_id
  WHERE a.deleted_at IS NULL`;

async function activeApps(db: Db) {
  return (await db.query(APP_SELECT)).rows.map(decorate);
}

export async function dashboard(db: Db, userId: string) {
  const apps = await activeApps(db);
  const live = apps.filter((a) => a.lifecycle !== 'retired');
  const by = (k: string) => live.reduce((m: Record<string, number>, a) => { const v = a[k] ?? 'unknown'; m[v] = (m[v] ?? 0) + 1; return m; }, {});
  const avgQuality = live.length ? Math.round(live.reduce((s, a) => s + a.quality, 0) / live.length) : 0;
  const stale = live.filter((a) => !a.last_verified_at || Date.now() - new Date(a.last_verified_at).getTime() > 180 * 864e5).length;
  const noOwner = live.filter((a) => !a.business_owner_id).length;
  const totalCost = live.reduce((s, a) => s + (a.annual_cost ?? 0), 0);
  const [contracts, myTasks, pendingCr, counts, recent, dups] = await Promise.all([
    db.query(`SELECT x.id, x.name, x.end_date, v.name AS vendor_name, (x.end_date - make_interval(months => x.notice_months))::date AS notice_date
                FROM contracts x LEFT JOIN vendors v ON v.id = x.vendor_id
               WHERE x.end_date IS NOT NULL AND (x.end_date - make_interval(months => x.notice_months)) <= now() + interval '120 days'
                 AND x.end_date >= now()::date ORDER BY notice_date LIMIT 8`),
    db.query(`SELECT count(*)::int AS n FROM tasks WHERE assignee_id = $1 AND status = 'open'`, [userId]),
    db.query(`SELECT count(*)::int AS n FROM change_requests WHERE status = 'pending'`),
    db.query(`SELECT (SELECT count(*) FROM vendors)::int AS vendors, (SELECT count(*) FROM capabilities)::int AS capabilities,
                     (SELECT count(*) FROM relations)::int AS relations, (SELECT count(*) FROM initiatives WHERE status IN ('approved','in_progress'))::int AS active_initiatives,
                     (SELECT count(*) FROM components)::int AS components`),
    db.query(`SELECT id, actor_label, channel, action, entity_type, entity_id, summary, created_at FROM audit_log ORDER BY created_at DESC LIMIT 8`),
    duplicateCandidates(db, apps),
  ]);
  return {
    totals: { applications: live.length, retired: apps.length - live.length, avgQuality, stale, noOwner, totalCost, ...counts.rows[0],
      myOpenTasks: myTasks.rows[0].n, pendingChanges: pendingCr.rows[0].n, duplicateCandidates: dups.length,
      aiSystems: live.filter((a) => a.is_ai_system).length, personalData: live.filter((a) => a.personal_data && a.personal_data !== 'none').length },
    byLifecycle: by('lifecycle'), byCriticality: by('criticality'), byHosting: by('hosting'), byTime: by('time_class'),
    qualityBuckets: {
      low: live.filter((a) => a.quality < 50).length, mid: live.filter((a) => a.quality >= 50 && a.quality < 80).length, high: live.filter((a) => a.quality >= 80).length,
    },
    upcomingNotices: contracts.rows,
    recentActivity: recent.rows,
    worstQuality: live.sort((a, b) => a.quality - b.quality).slice(0, 6).map((a) => ({ id: a.id, name: a.name, quality: a.quality, missing: a.quality_missing })),
  };
}

/** Name-based duplicate candidates (normalised equality or trigram similarity), plus shared vendor+capability. */
export async function duplicateCandidates(db: Db, preloaded?: any[]) {
  const sim = await db.query(
    `SELECT a.id AS a_id, a.name AS a_name, b.id AS b_id, b.name AS b_name, similarity(a.name, b.name) AS score
       FROM applications a JOIN applications b ON a.id < b.id
      WHERE a.deleted_at IS NULL AND b.deleted_at IS NULL AND a.lifecycle <> 'retired' AND b.lifecycle <> 'retired'
        AND similarity(a.name, b.name) > 0.5`);
  const apps = preloaded ?? (await activeApps(db));
  const byNorm = new Map<string, any[]>();
  for (const a of apps.filter((x: any) => x.lifecycle !== 'retired')) {
    const n = normaliseName(a.name); if (n.length < 3) continue;
    byNorm.set(n, [...(byNorm.get(n) ?? []), a]);
  }
  const pairs = new Map<string, any>();
  const key = (x: string, y: string) => [x, y].sort().join(':');
  for (const r of sim.rows) pairs.set(key(r.a_id, r.b_id), { a: { id: r.a_id, name: r.a_name }, b: { id: r.b_id, name: r.b_name }, score: Math.round(Number(r.score) * 100), reason: 'name_similarity' });
  for (const list of byNorm.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      pairs.set(key(list[i].id, list[j].id), { a: { id: list[i].id, name: list[i].name }, b: { id: list[j].id, name: list[j].name }, score: 100, reason: 'same_normalised_name' });
    }
  }
  return [...pairs.values()].sort((x, y) => y.score - x.score);
}

/** Overlap per capability: capabilities supported by >1 active application. */
export async function capabilityOverlap(db: Db) {
  const r = await db.query(
    `SELECT c.id, c.name, c.code,
            json_agg(json_build_object('id', a.id, 'name', a.name, 'lifecycle', a.lifecycle, 'time_class', a.time_class,
                     'annual_cost', a.annual_cost, 'user_count', a.user_count, 'vendor_name', v.name) ORDER BY a.name) AS applications,
            count(*)::int AS n, coalesce(sum(a.annual_cost), 0) AS total_cost
       FROM capabilities c
       JOIN application_capabilities ac ON ac.capability_id = c.id
       JOIN applications a ON a.id = ac.application_id AND a.deleted_at IS NULL AND a.lifecycle NOT IN ('retired')
       LEFT JOIN vendors v ON v.id = a.vendor_id
      GROUP BY c.id HAVING count(*) > 1 ORDER BY count(*) DESC, total_cost DESC`);
  return r.rows.map((row) => {
    const apps = row.applications as any[];
    const costs = apps.map((a) => a.annual_cost ?? 0).sort((a, b) => b - a);
    // Savings potential: if consolidated onto the most-used app, the others' cost is the upper bound.
    return { ...row, savings_potential: costs.slice(1).reduce((s, c) => s + c, 0) };
  });
}

export async function capabilityMap(db: Db) {
  const caps = (await db.query(`SELECT c.id, c.name, c.code, c.parent_id, c.sort, c.description,
      coalesce(json_agg(json_build_object('id', a.id, 'name', a.name, 'time_class', a.time_class, 'lifecycle', a.lifecycle)) FILTER (WHERE a.id IS NOT NULL), '[]') AS applications
      FROM capabilities c LEFT JOIN application_capabilities ac ON ac.capability_id = c.id
      LEFT JOIN applications a ON a.id = ac.application_id AND a.deleted_at IS NULL AND a.lifecycle <> 'retired'
      GROUP BY c.id ORDER BY c.sort, c.code NULLS LAST, c.name`)).rows;
  return caps;
}

export async function compliance(db: Db) {
  const apps = (await activeApps(db)).filter((a) => a.lifecycle !== 'retired');
  const pick = (a: any) => ({ id: a.id, name: a.name, vendor_name: a.vendor_name, bio_level: a.bio_level, nis2_critical: a.nis2_critical,
    personal_data: a.personal_data, dpa_status: a.dpa_status, is_ai_system: a.is_ai_system, ai_risk_class: a.ai_risk_class, ai_purpose: a.ai_purpose,
    criticality: a.criticality, business_owner_name: a.business_owner_name, hosting: a.hosting });
  return {
    summary: {
      total: apps.length,
      bioUnclassified: apps.filter((a) => !a.bio_level).length,
      nis2Critical: apps.filter((a) => a.nis2_critical).length,
      personalData: apps.filter((a) => a.personal_data === 'regular' || a.personal_data === 'special').length,
      specialPersonalData: apps.filter((a) => a.personal_data === 'special').length,
      personalDataNoDpa: apps.filter((a) => (a.personal_data === 'regular' || a.personal_data === 'special') && a.dpa_status !== 'yes' && a.hosting !== 'on_premise').length,
      personalDataUnknown: apps.filter((a) => !a.personal_data).length,
      aiSystems: apps.filter((a) => a.is_ai_system).length,
      aiHighRisk: apps.filter((a) => a.is_ai_system && (a.ai_risk_class === 'high' || a.ai_risk_class === 'prohibited')).length,
      aiUnclassified: apps.filter((a) => a.is_ai_system && !a.ai_risk_class).length,
    },
    bio: apps.map(pick),
    privacy: apps.filter((a) => a.personal_data && a.personal_data !== 'none').map(pick),
    ai: apps.filter((a) => a.is_ai_system).map(pick),
    issues: [
      ...apps.filter((a) => (a.personal_data === 'regular' || a.personal_data === 'special') && a.dpa_status !== 'yes' && a.hosting !== 'on_premise')
        .map((a) => ({ type: 'dpa_missing', severity: a.personal_data === 'special' ? 'high' : 'medium', application: pick(a) })),
      ...apps.filter((a) => a.nis2_critical && !a.bio_level).map((a) => ({ type: 'nis2_unclassified', severity: 'high', application: pick(a) })),
      ...apps.filter((a) => a.is_ai_system && !a.ai_risk_class).map((a) => ({ type: 'ai_unclassified', severity: 'medium', application: pick(a) })),
      ...apps.filter((a) => a.is_ai_system && a.ai_risk_class === 'prohibited').map((a) => ({ type: 'ai_prohibited', severity: 'critical', application: pick(a) })),
      ...apps.filter((a) => (a.criticality === 'critical' || a.nis2_critical) && !a.business_owner_id).map((a) => ({ type: 'critical_no_owner', severity: 'high', application: pick(a) })),
    ],
  };
}

export async function lifecycleRisks(db: Db) {
  const apps = (await db.query(`SELECT a.id, a.name, a.end_of_life_date, a.lifecycle, a.criticality FROM applications a
     WHERE a.deleted_at IS NULL AND a.lifecycle <> 'retired' AND a.end_of_life_date IS NOT NULL AND a.end_of_life_date < now() + interval '365 days'
     ORDER BY a.end_of_life_date`)).rows;
  const comps = (await db.query(`SELECT c.id, c.name, c.version_label, c.end_of_life_date, c.radar,
      coalesce(json_agg(json_build_object('id', a.id, 'name', a.name)) FILTER (WHERE a.id IS NOT NULL), '[]') AS applications
      FROM components c LEFT JOIN application_components ac ON ac.component_id = c.id
      LEFT JOIN applications a ON a.id = ac.application_id AND a.deleted_at IS NULL AND a.lifecycle <> 'retired'
     WHERE (c.end_of_life_date IS NOT NULL AND c.end_of_life_date < now() + interval '365 days') OR c.radar IN ('hold','retire')
     GROUP BY c.id ORDER BY c.end_of_life_date NULLS LAST`)).rows;
  return { applications: apps, components: comps };
}

export async function costs(db: Db) {
  const [byVendor, byCap, byOrg, byTime, total] = await Promise.all([
    db.query(`SELECT coalesce(v.name, '—') AS label, sum(a.annual_cost) AS cost, count(*)::int AS n FROM applications a LEFT JOIN vendors v ON v.id = a.vendor_id
               WHERE a.deleted_at IS NULL AND a.lifecycle <> 'retired' AND a.annual_cost > 0 GROUP BY v.name ORDER BY cost DESC LIMIT 15`),
    db.query(`SELECT c.name AS label, sum(a.annual_cost) AS cost, count(*)::int AS n FROM capabilities c JOIN application_capabilities ac ON ac.capability_id = c.id
               JOIN applications a ON a.id = ac.application_id WHERE a.deleted_at IS NULL AND a.lifecycle <> 'retired' AND a.annual_cost > 0 GROUP BY c.name ORDER BY cost DESC LIMIT 15`),
    db.query(`SELECT coalesce(o.name, '—') AS label, sum(a.annual_cost) AS cost, count(*)::int AS n FROM applications a LEFT JOIN org_units o ON o.id = a.org_unit_id
               WHERE a.deleted_at IS NULL AND a.lifecycle <> 'retired' AND a.annual_cost > 0 GROUP BY o.name ORDER BY cost DESC LIMIT 15`),
    db.query(`SELECT coalesce(a.time_class, 'unassessed') AS label, sum(coalesce(a.annual_cost,0)) AS cost, count(*)::int AS n FROM applications a
               WHERE a.deleted_at IS NULL AND a.lifecycle <> 'retired' GROUP BY a.time_class ORDER BY cost DESC`),
    db.query(`SELECT coalesce(sum(annual_cost),0) AS total, coalesce(sum(annual_cost) FILTER (WHERE time_class = 'eliminate'),0) AS eliminate,
                     coalesce(sum(annual_cost) FILTER (WHERE time_class = 'migrate'),0) AS migrate
                FROM applications WHERE deleted_at IS NULL AND lifecycle <> 'retired'`),
  ]);
  const overlap = await capabilityOverlap(db);
  return { byVendor: byVendor.rows, byCapability: byCap.rows, byOrgUnit: byOrg.rows, byTime: byTime.rows, ...total.rows[0],
    overlapSavings: overlap.reduce((s, o) => s + Number(o.savings_potential), 0) };
}

export async function impactAnalysis(db: Db, appId: string) {
  // Transitive dependents up to depth 3 (who breaks if this application goes away)
  const r = await db.query(
    `WITH RECURSIVE dep(id, depth, path) AS (
        SELECT $1::uuid, 0, ARRAY[$1::uuid]
        UNION ALL
        SELECT CASE WHEN r.target_id = d.id THEN r.source_id ELSE r.target_id END, d.depth + 1,
               d.path || CASE WHEN r.target_id = d.id THEN r.source_id ELSE r.target_id END
          FROM dep d JOIN relations r ON (r.target_id = d.id OR (r.source_id = d.id AND r.type <> 'depends_on'))
         WHERE d.depth < 3 AND NOT (CASE WHEN r.target_id = d.id THEN r.source_id ELSE r.target_id END = ANY(d.path))
     )
     SELECT a.id, a.name, a.criticality, a.lifecycle, min(dep.depth)::int AS depth
       FROM dep JOIN applications a ON a.id = dep.id AND a.deleted_at IS NULL
      WHERE dep.depth > 0 GROUP BY a.id ORDER BY depth, a.name`, [appId]);
  return { affected: r.rows, critical: r.rows.filter((x) => x.criticality === 'critical' || x.criticality === 'high').length };
}
