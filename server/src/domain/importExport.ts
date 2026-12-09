import Papa from 'papaparse';
import { z } from 'zod';
import type { Db } from '../db/pool.js';
import type { Actor } from '../auth/session.js';
import { requireRole } from '../auth/session.js';
import { createApplicationSchema, createApplication, updateApplication, listApplications } from './applications.js';
import { audit } from './audit.js';
import { normaliseName } from './scoring.js';
import { badRequest } from '../lib/errors.js';

/** Target fields that can be imported, with header synonyms (NL/EN, lowercase, normalised). */
export const IMPORT_FIELDS: Record<string, string[]> = {
  name: ['naam', 'name', 'applicatie', 'applicatienaam', 'application', 'applicationname', 'app', 'systeem', 'systeemnaam', 'pakket', 'product'],
  short_description: ['korteomschrijving', 'shortdescription', 'samenvatting', 'summary'],
  description: ['omschrijving', 'beschrijving', 'description', 'toelichting', 'functie', 'doel'],
  lifecycle: ['lifecycle', 'levenscyclus', 'status', 'fase', 'lifecyclestatus'],
  criticality: ['criticality', 'kritikaliteit', 'kritiek', 'belang', 'prioriteit', 'businesscriticality', 'bedrijfskritisch'],
  hosting: ['hosting', 'hostingvorm', 'deployment', 'locatie', 'typehosting'],
  vendor: ['leverancier', 'vendor', 'supplier', 'fabrikant', 'producent', 'manufacturer'],
  business_owner: ['eigenaar', 'owner', 'businessowner', 'applicatieeigenaar', 'proceseigenaar', 'producteigenaar', 'functioneeleigenaar', 'functioneelbeheerder'],
  technical_owner: ['technischeigenaar', 'technicalowner', 'technischbeheerder', 'itowner', 'beheerder'],
  org_unit: ['afdeling', 'organisatieonderdeel', 'department', 'orgunit', 'directie', 'team', 'organisatieeenheid'],
  capabilities: ['capability', 'capabilities', 'bedrijfsfunctie', 'bedrijfsfuncties', 'referentiecomponent', 'gemmacomponent', 'domein'],
  user_count: ['gebruikers', 'aantalgebruikers', 'users', 'usercount', 'numberofusers'],
  annual_cost: ['kosten', 'jaarkosten', 'kostenperjaar', 'annualcost', 'cost', 'licentiekosten', 'tco'],
  url: ['url', 'link', 'website'],
  version_label: ['versie', 'version'],
  go_live_date: ['ingebruikname', 'golive', 'golivedate', 'startdatum'],
  end_of_life_date: ['einddatum', 'endoflife', 'eol', 'uitfaseerdatum', 'endoflifedate'],
  bio_level: ['bio', 'bbn', 'bioniveau', 'beveiligingsniveau', 'classificatie'],
  personal_data: ['persoonsgegevens', 'personaldata', 'avg', 'gdpr', 'privacy'],
  dpa_status: ['verwerkersovereenkomst', 'dpa', 'vwo'],
  is_ai_system: ['ai', 'aisysteem', 'algoritme', 'aisystem'],
  tags: ['tags', 'labels', 'trefwoorden'],
};

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

export function autoMap(headers: string[]): Record<string, string | null> {
  const used = new Set<string>();
  const out: Record<string, string | null> = {};
  for (const h of headers) {
    const n = norm(h);
    let hit: string | null = null;
    for (const [field, syns] of Object.entries(IMPORT_FIELDS)) {
      if (used.has(field)) continue;
      if (syns.includes(n) || norm(field) === n) { hit = field; break; }
    }
    if (!hit) for (const [field, syns] of Object.entries(IMPORT_FIELDS)) {
      if (used.has(field)) continue;
      if (syns.some((s) => s.length >= 4 && n.includes(s))) { hit = field; break; }
    }
    if (hit) used.add(hit);
    out[h] = hit;
  }
  return out;
}

const VALUE_MAPS: Record<string, [RegExp, string][]> = {
  lifecycle: [[/idee|idea|wens/i, 'idea'], [/gepland|planned|plan/i, 'planned'], [/ontwikkel|develop|bouw|implementa/i, 'development'],
    [/uitfaser|phase.?out|afbouw|sunset|end.?of/i, 'phase_out'], [/uitgefaseerd|retired|buiten gebruik|archief|decommission/i, 'retired'],
    [/product|live|in gebruik|actief|active|operational|operationeel/i, 'production']],
  criticality: [[/kritiek|critical|zeer hoog|missie/i, 'critical'], [/hoog|high/i, 'high'], [/midden|gemiddeld|medium|normaal/i, 'medium'], [/laag|low/i, 'low']],
  hosting: [[/saas|software as/i, 'saas'], [/hybri/i, 'hybrid'], [/on.?prem|lokaal|eigen (rekencentrum|datacenter)|intern/i, 'on_premise'], [/cloud|azure|aws|gcp|iaas|paas/i, 'cloud']],
  bio_level: [[/3|bbn ?3|hoog/i, 'bbn3'], [/2|bbn ?2|midden/i, 'bbn2'], [/1|bbn ?1|basis|laag/i, 'bbn1']],
  personal_data: [[/bijzonder|special|gevoelig|medisch|bsn/i, 'special'], [/^(nee|no|geen|none|n)$/i, 'none'], [/ja|yes|regulier|gewoon|regular|y/i, 'regular']],
  dpa_status: [[/n\.?v\.?t|n\/a|na$/i, 'na'], [/ja|yes|getekend|signed|aanwezig|y/i, 'yes'], [/nee|no|ontbreekt|missing|n/i, 'no']],
};

function mapValue(field: string, raw: string): string | null {
  const rules = VALUE_MAPS[field];
  if (!rules) return raw;
  for (const [re, v] of rules) if (re.test(raw)) return v;
  return null;
}

export function parseNumber(raw: string): number | null {
  let s = raw.replace(/[€$\s]|eur/gi, '');
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 12.500,00
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})$/);
  if (m) return `${m[1]}-12-31`;
  return null;
}
const parseBool = (raw: string) => /^(ja|yes|true|waar|y|j|1|x)$/i.test(raw.trim());

export const importSchema = z.object({
  csv: z.string().max(5_000_000),
  mapping: z.record(z.string(), z.string().nullable()).optional(),
  duplicates: z.enum(['skip', 'update', 'create']).default('skip'),
  commit: z.boolean().default(false),
});

export async function importApplications(db: Db, actor: Actor, raw: unknown, memberLookup: Map<string, string> = new Map()) {
  requireRole(actor, 'editor');
  const input = importSchema.parse(raw);
  const parsed = Papa.parse<Record<string, string>>(input.csv.replace(/^﻿/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
  const headers = (parsed.meta.fields ?? []).filter(Boolean);
  if (!headers.length) throw badRequest('Geen kolommen gevonden. Is de eerste regel een kopregel?');
  const mapping = input.mapping ?? autoMap(headers);
  if (!Object.values(mapping).includes('name')) {
    return { headers, mapping, rows: [], summary: { total: parsed.data.length, valid: 0, errors: 0, duplicates: 0 }, needsMapping: true };
  }

  const [vendors, orgs, caps, existing] = await Promise.all([
    db.query('SELECT id, name FROM vendors'),
    db.query('SELECT id, name FROM org_units'),
    db.query('SELECT id, name, code FROM capabilities'),
    db.query('SELECT id, name, version FROM applications WHERE deleted_at IS NULL'),
  ]);
  const vendorByName = new Map(vendors.rows.map((v) => [v.name.toLowerCase(), v.id]));
  const orgByName = new Map(orgs.rows.map((v) => [v.name.toLowerCase(), v.id]));
  const capByName = new Map<string, string>();
  for (const c of caps.rows) { capByName.set(c.name.toLowerCase(), c.id); if (c.code) capByName.set(c.code.toLowerCase(), c.id); }
  const existingByNorm = new Map(existing.rows.map((a) => [normaliseName(a.name) || a.name.toLowerCase(), a]));

  const seenInFile = new Set<string>();
  const rows = parsed.data.map((r, idx) => {
    const errors: string[] = []; const warnings: string[] = [];
    const data: any = {}; const extra: any = {};
    for (const [header, field] of Object.entries(mapping)) {
      if (!field) continue;
      const v = (r[header] ?? '').toString().trim();
      if (!v) continue;
      switch (field) {
        case 'user_count': { const n = parseNumber(v); if (n === null) warnings.push(`"${header}" is geen getal`); else data.user_count = Math.round(n); break; }
        case 'annual_cost': { const n = parseNumber(v); if (n === null) warnings.push(`"${header}" is geen bedrag`); else data.annual_cost = n; break; }
        case 'go_live_date': case 'end_of_life_date': { const d = parseDate(v); if (!d) warnings.push(`"${header}": onbekende datum`); else data[field] = d; break; }
        case 'is_ai_system': data.is_ai_system = parseBool(v); break;
        case 'tags': data.tags = v.split(/[,;|]/).map((t) => t.trim()).filter(Boolean).slice(0, 30); break;
        case 'vendor': extra.vendor = v; break;
        case 'org_unit': extra.org_unit = v; break;
        case 'capabilities': extra.capabilities = v.split(/[,;|]/).map((t) => t.trim()).filter(Boolean); break;
        case 'business_owner': case 'technical_owner': extra[field] = v; break;
        case 'lifecycle': case 'criticality': case 'hosting': case 'bio_level': case 'personal_data': case 'dpa_status': {
          const m = mapValue(field, v); if (m) data[field] = m; else warnings.push(`"${v}" niet herkend voor ${header}`); break;
        }
        default: data[field] = v;
      }
    }
    if (!data.name) errors.push('Naam ontbreekt');
    const n = data.name ? normaliseName(data.name) || data.name.toLowerCase() : '';
    const dup = n ? existingByNorm.get(n) : undefined;
    const repeatInFile = !!n && seenInFile.has(n);
    if (repeatInFile) warnings.push(input.duplicates === 'create' ? 'Komt meerdere keren voor in dit bestand' : 'Komt eerder in dit bestand voor; deze regel wordt overgeslagen');
    if (n) seenInFile.add(n);
    // owners by e-mail (members only)
    for (const k of ['business_owner', 'technical_owner'] as const) {
      if (!extra[k]) continue;
      const id = memberLookup.get(extra[k].toLowerCase());
      if (id) data[`${k}_id`] = id; else warnings.push(`Eigenaar "${extra[k]}" is (nog) geen gebruiker; niet gekoppeld`);
    }
    const check = createApplicationSchema.safeParse(data);
    if (!check.success) errors.push(...check.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
    const action = errors.length ? 'error' : repeatInFile && input.duplicates !== 'create' ? 'skip' : dup ? (input.duplicates === 'skip' ? 'skip' : input.duplicates === 'update' ? 'update' : 'create') : 'create';
    return { row: idx + 2, data, extra, errors, warnings, duplicateOf: dup ? { id: dup.id, name: dup.name } : null, action };
  });

  const summary = {
    total: rows.length, valid: rows.filter((r) => !r.errors.length).length, errors: rows.filter((r) => r.errors.length).length,
    duplicates: rows.filter((r) => r.duplicateOf).length,
    toCreate: rows.filter((r) => r.action === 'create').length, toUpdate: rows.filter((r) => r.action === 'update').length,
    toSkip: rows.filter((r) => r.action === 'skip').length,
  };
  if (!input.commit) return { headers, mapping, rows: rows.slice(0, 500), summary, needsMapping: false };

  let created = 0, updated = 0;
  for (const r of rows) {
    if (r.action !== 'create' && r.action !== 'update') continue;
    const d = { ...r.data };
    if (r.extra.vendor) {
      let id = vendorByName.get(r.extra.vendor.toLowerCase());
      if (!id) {
        id = (await db.query(`INSERT INTO vendors(tenant_id, name) VALUES (current_setting('app.tenant_id')::uuid, $1) ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [r.extra.vendor])).rows[0].id as string;
        vendorByName.set(r.extra.vendor.toLowerCase(), id);
      }
      d.vendor_id = id;
    }
    if (r.extra.org_unit) {
      let id = orgByName.get(r.extra.org_unit.toLowerCase());
      if (!id) {
        id = (await db.query(`INSERT INTO org_units(tenant_id, name) VALUES (current_setting('app.tenant_id')::uuid, $1) RETURNING id`, [r.extra.org_unit])).rows[0].id as string;
        orgByName.set(r.extra.org_unit.toLowerCase(), id);
      }
      d.org_unit_id = id;
    }
    if (r.extra.capabilities?.length) {
      d.capability_ids = [];
      for (const name of r.extra.capabilities) {
        let id = capByName.get(name.toLowerCase());
        if (!id) {
          id = (await db.query(`INSERT INTO capabilities(tenant_id, name) VALUES (current_setting('app.tenant_id')::uuid, $1) RETURNING id`, [name])).rows[0].id as string;
          capByName.set(name.toLowerCase(), id);
        }
        d.capability_ids.push(id);
      }
    }
    if (r.action === 'update' && r.duplicateOf) { await updateApplication(db, { ...actor, label: actor.label + ' (import)' }, r.duplicateOf.id, d); updated++; }
    else { await createApplication(db, { ...actor, label: actor.label + ' (import)' }, d); created++; }
  }
  await audit(db, actor, { action: 'import', entityType: 'application', summary: `Import: ${created} aangemaakt, ${updated} bijgewerkt` });
  return { headers, mapping, summary: { ...summary, created, updated }, rows: [], needsMapping: false };
}

const EXPORT_COLS: [string, string][] = [
  ['name', 'Naam'], ['short_description', 'Korte omschrijving'], ['lifecycle', 'Levenscyclus'], ['criticality', 'Kritikaliteit'],
  ['hosting', 'Hosting'], ['vendor_name', 'Leverancier'], ['business_owner_email', 'Eigenaar'], ['technical_owner_email', 'Technisch eigenaar'],
  ['org_unit_name', 'Afdeling'], ['capabilities', 'Capabilities'], ['user_count', 'Gebruikers'], ['annual_cost', 'Jaarkosten'],
  ['time_class', 'TIME'], ['bio_level', 'BIO'], ['nis2_critical', 'NIS2-kritiek'], ['personal_data', 'Persoonsgegevens'],
  ['dpa_status', 'Verwerkersovereenkomst'], ['is_ai_system', 'AI-systeem'], ['ai_risk_class', 'AI-risicoklasse'],
  ['end_of_life_date', 'Einddatum'], ['quality', 'Kwaliteitsscore'], ['last_verified_at', 'Laatst geverifieerd'], ['tags', 'Tags'],
];

export async function exportApplications(db: Db, format: 'csv' | 'json', kind: 'all' | 'algoritmeregister' = 'all') {
  const { items } = await listApplications(db, { limit: 1000 });
  if (kind === 'algoritmeregister') {
    const rows = items.filter((a) => a.is_ai_system).map((a) => ({
      naam: a.name, korte_omschrijving: a.short_description ?? '', doel: a.ai_purpose ?? '', risicoklasse_ai_act: a.ai_risk_class ?? 'onbekend',
      organisatie_onderdeel: a.org_unit_name ?? '', leverancier: a.vendor_name ?? '', status: a.lifecycle,
      verwerkt_persoonsgegevens: a.personal_data ?? 'onbekend', contact: a.business_owner_email ?? '', laatst_gecontroleerd: a.last_verified_at ?? '',
    }));
    return format === 'json' ? JSON.stringify(rows, null, 2) : '﻿' + Papa.unparse(rows, { delimiter: ';' });
  }
  if (format === 'json') return JSON.stringify(items, null, 2);
  const rows = items.map((a) => Object.fromEntries(EXPORT_COLS.map(([k, label]) => {
    let v = (a as any)[k];
    if (k === 'capabilities') v = (v ?? []).map((c: any) => c.name).join(', ');
    if (k === 'tags') v = (v ?? []).join(', ');
    if (typeof v === 'boolean') v = v ? 'ja' : 'nee';
    if (v instanceof Date) v = v.toISOString();
    return [label, v ?? ''];
  })));
  return '﻿' + Papa.unparse(rows, { delimiter: ';' });
}
