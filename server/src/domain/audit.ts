import type { Db } from '../db/pool.js';
import type { Actor } from '../auth/session.js';

export async function audit(db: Db, actor: Actor | null, a: {
  action: string; entityType: string; entityId?: string | null; summary: string; diff?: unknown;
}) {
  await db.query(
    `INSERT INTO audit_log(tenant_id, actor_id, actor_label, channel, action, entity_type, entity_id, summary, diff)
     VALUES (current_setting('app.tenant_id')::uuid, $1,$2,$3,$4,$5,$6,$7,$8)`,
    [actor?.userId ?? null, actor?.label ?? 'system', actor?.channel ?? 'system', a.action, a.entityType,
     a.entityId ?? null, a.summary, a.diff === undefined ? null : JSON.stringify(a.diff)],
  );
}

/** Compact diff of changed keys. */
export function diffObjects(before: Record<string, any>, after: Record<string, any>, keys: string[]) {
  const d: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of keys) {
    const a = before?.[k], b = after?.[k];
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) d[k] = { from: a ?? null, to: b ?? null };
  }
  return d;
}
