import { sys, withTenant, type Db } from '../db/pool.js';
import { GEMMA, GENERIC } from './templates.js';
import { badRequest, conflict } from '../lib/errors.js';

export type TenantTemplate = 'empty' | 'gemma' | 'generic' | 'demo';

export function slugify(name: string) {
  return name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 38) || 'org';
}

export async function uniqueSlug(base: string) {
  let slug = slugify(base); if (slug.length < 3) slug = (slug + '-org').slice(0, 38);
  for (let i = 0; i < 50; i++) {
    const s = i ? `${slug.slice(0, 34)}-${i + 1}` : slug;
    if (!(await sys('SELECT 1 FROM tenants WHERE slug = $1', [s])).rowCount) return s;
  }
  throw conflict('SLUG_TAKEN', 'Kon geen unieke naam genereren');
}

export async function createTenant(input: { name: string; slug?: string; ownerId: string; template?: TenantTemplate; plan?: string }) {
  const slug = input.slug ? slugify(input.slug) : await uniqueSlug(input.name);
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) throw badRequest('Ongeldige korte naam (alleen a-z, 0-9 en -)');
  if ((await sys('SELECT 1 FROM tenants WHERE slug = $1', [slug])).rowCount) throw conflict('SLUG_TAKEN', 'Deze korte naam is al in gebruik');
  const t = (await sys(`INSERT INTO tenants(slug, name, plan) VALUES ($1,$2,$3) RETURNING *`, [slug, input.name.trim(), input.plan ?? 'pro'])).rows[0];
  await sys(`INSERT INTO memberships(tenant_id, user_id, role) VALUES ($1,$2,'owner')`, [t.id, input.ownerId]);
  await applyTemplate(t.id, input.template ?? 'gemma', input.ownerId);
  return t;
}

export async function applyCapabilities(db: Db, caps: typeof GEMMA) {
  let sort = 0;
  for (const c of caps) {
    const parent = (await db.query(`INSERT INTO capabilities(tenant_id, code, name, sort) VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3) RETURNING id`, [c.code, c.name, sort++])).rows[0].id;
    for (const ch of c.children ?? []) {
      await db.query(`INSERT INTO capabilities(tenant_id, code, name, parent_id, sort) VALUES (current_setting('app.tenant_id')::uuid, $1, $2, $3, $4)`, [ch.code, ch.name, parent, sort++]);
    }
  }
}

export async function applyTemplate(tenantId: string, template: TenantTemplate, ownerId: string) {
  if (template === 'empty') return;
  await withTenant(tenantId, async (db) => {
    if ((await db.query('SELECT 1 FROM capabilities LIMIT 1')).rowCount) return;
    await applyCapabilities(db, template === 'generic' ? GENERIC : GEMMA);
    if (template === 'demo') {
      const { seedDemoPortfolio } = await import('./demo.js');
      await seedDemoPortfolio(db, ownerId);
    }
  });
}
