import type { Db } from './db/pool.js';

// Content-free audit trail: who did what to which id. Never bodies or text.
export async function audit(db: Db, actor: { id: string; role: string } | null, action: string, targetType?: string, targetId?: string) {
  await db.query('insert into audit_log (actor_id, actor_role, action, target_type, target_id) values ($1,$2,$3,$4,$5)', [
    actor?.id ?? null, actor?.role ?? null, action, targetType ?? null, targetId ?? null,
  ]);
}
