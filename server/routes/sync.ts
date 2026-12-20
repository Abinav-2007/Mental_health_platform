// Offline-first sync (F10): idempotent by change_id, conflicts keep both versions, consent stamped at sync.
import { Router } from 'express';
import { z } from 'zod';
import type { Pool, Db } from '../db/pool.js';
import { tx } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { me, requireRole } from '../authz.js';
import { changeSchema, recordSchemas, type Change, type RecordKind } from '../../shared/schemas.js';
import { checkinId, habitTickId } from '../../shared/ids.js';
import { consentVersion } from '../consent.js';
import { deleteRecord, packsIncluding } from '../lineage.js';

export interface ChangeResult {
  change_id: string;
  id: string;
  status: 'applied' | 'duplicate' | 'conflict' | 'invalid';
  rev?: number;
  error?: string;
  affected_packs?: number;
}

export function validateData(userId: string, kind: RecordKind, id: string, data: unknown) {
  const r = recordSchemas[kind].safeParse(data);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const v = r.data as Record<string, unknown>;
  if (kind === 'checkin' && id !== checkinId(userId, v.day as string)) throw new HttpError(400, 'check-in id must match its day');
  if (kind === 'habit_tick' && id !== habitTickId(userId, v.habit_id as string, v.day as string)) throw new HttpError(400, 'habit tick id must match habit and day');
  return v;
}

async function checkHabitLimit(c: Db, userId: string, id: string, data: Record<string, unknown>) {
  if (data.archived) return;
  const { rows } = await c.query(
    `select count(*)::int n from records where user_id = $1 and kind = 'habit' and id <> $2 and coalesce((data->>'archived')::boolean, false) = false`,
    [userId, id],
  );
  if (rows[0].n >= 3) throw new HttpError(400, 'You can track up to three habits. Archive one first.');
}

export async function writeRecord(c: Db, userId: string, kind: RecordKind, id: string, data: Record<string, unknown>, existingRev: number | null) {
  if (kind === 'habit') await checkHabitLimit(c, userId, id, data);
  const cv = await consentVersion(c, userId);
  if (existingRev === null) {
    await c.query('insert into records (id, user_id, kind, rev, data, consent_version) values ($1,$2,$3,1,$4,$5)', [id, userId, kind, data, cv]);
    await c.query('delete from tombstones where record_id = $1 and user_id = $2', [id, userId]);
    return 1;
  }
  await c.query(
    `update records set data = $3, rev = rev + 1, consent_version = $4, updated_at = now(), seq = nextval('sync_seq') where id = $1 and user_id = $2`,
    [id, userId, data, cv],
  );
  return existingRev + 1;
}

async function applyChange(pool: Pool, userId: string, ch: Change): Promise<ChangeResult> {
  return tx(pool, async (c) => {
    // Serialize concurrent changes to the same record (two tabs, or a retry racing the original), including new records.
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [ch.id]);
    const prior = await c.query('select result from applied_changes where change_id = $1 and user_id = $2', [ch.change_id, userId]);
    if (prior.rows[0]) return { ...prior.rows[0].result, status: 'duplicate' } as ChangeResult;
    const base: ChangeResult = { change_id: ch.change_id, id: ch.id, status: 'applied' };
    let result: ChangeResult;
    try {
      const recQ = await c.query('select user_id, kind, rev from records where id = $1 for update', [ch.id]);
      const rec = recQ.rows[0];
      if (rec && (rec.user_id !== userId || rec.kind !== ch.kind)) throw new HttpError(400, 'unknown record');
      const conflict = async (reason: 'edited_elsewhere' | 'deleted_elsewhere', data: unknown) => {
        await c.query('insert into conflicts (user_id, record_id, kind, data, reason) values ($1,$2,$3,$4,$5)', [userId, ch.id, ch.kind, data, reason]);
        return { ...base, status: 'conflict' as const, rev: rec?.rev };
      };
      if (ch.deleted) {
        if (!rec) result = base;
        else if (rec.rev !== ch.base_rev) result = await conflict('edited_elsewhere', { __delete: true });
        else {
          const packs = await packsIncluding(c, userId, ch.id);
          await deleteRecord(c, userId, ch.id, ch.kind);
          result = { ...base, affected_packs: packs.length };
        }
      } else {
        const data = validateData(userId, ch.kind, ch.id, ch.data);
        if (!rec) {
          const tomb = await c.query('select 1 from tombstones where record_id = $1 and user_id = $2', [ch.id, userId]);
          if (tomb.rows.length || ch.base_rev !== 0) result = await conflict('deleted_elsewhere', data);
          else result = { ...base, rev: await writeRecord(c, userId, ch.kind, ch.id, data, null) };
        } else if (rec.rev === ch.base_rev) {
          result = { ...base, rev: await writeRecord(c, userId, ch.kind, ch.id, data, rec.rev) };
        } else {
          result = await conflict('edited_elsewhere', data);
        }
      }
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      result = { ...base, status: 'invalid', error: e.message };
    }
    await c.query('insert into applied_changes (change_id, user_id, record_id, result) values ($1,$2,$3,$4)', [ch.change_id, userId, ch.id, result]);
    return result;
  });
}

export function syncRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('user'));

  r.post('/push', h(async (req, res) => {
    const u = me(req);
    const { changes } = parse(z.object({ changes: z.array(changeSchema).max(200) }), req.body);
    const results: ChangeResult[] = [];
    // Sequential on purpose: later changes in a batch may depend on earlier ones (same record edited twice offline).
    for (const ch of changes) results.push(await applyChange(pool, u.id, ch));
    res.json({ results });
  }));

  r.get('/pull', h(async (req, res) => {
    const u = me(req);
    const since = Number(req.query.since ?? 0) || 0;
    const records = await pool.query('select id, kind, rev, data, seq, created_at, updated_at from records where user_id = $1 and seq > $2 order by seq', [u.id, since]);
    const tombs = await pool.query('select record_id as id, kind, seq from tombstones where user_id = $1 and seq > $2', [u.id, since]);
    const conflicts = await pool.query(
      `select c.id, c.record_id, c.kind, c.data, c.reason, c.created_at, r.data as server_data, r.rev as server_rev
         from conflicts c left join records r on r.id = c.record_id
        where c.user_id = $1 and c.resolved_at is null order by c.created_at`, [u.id]);
    const cursor = Math.max(since, ...records.rows.map((x) => x.seq), ...tombs.rows.map((x) => x.seq));
    res.json({ records: records.rows, tombstones: tombs.rows, conflicts: conflicts.rows, cursor });
  }));

  r.post('/conflicts/:id/resolve', h(async (req, res) => {
    const u = me(req);
    const { choice } = parse(z.object({ choice: z.enum(['mine', 'server']) }), req.body);
    await tx(pool, async (c) => {
      const { rows } = await c.query('select * from conflicts where id = $1 and user_id = $2 and resolved_at is null for update', [req.params.id, u.id]);
      const cf = rows[0];
      if (!cf) throw new HttpError(404, 'Conflict not found or already resolved.');
      if (choice === 'mine') {
        const rec = (await c.query('select rev from records where id = $1 and user_id = $2 for update', [cf.record_id, u.id])).rows[0];
        if (cf.data?.__delete) {
          if (rec) await deleteRecord(c, u.id, cf.record_id, cf.kind);
        } else {
          const data = validateData(u.id, cf.kind, cf.record_id, cf.data);
          await writeRecord(c, u.id, cf.kind, cf.record_id, data, rec ? rec.rev : null);
        }
      }
      await c.query('update conflicts set resolved_at = now() where id = $1', [cf.id]);
    });
    res.json({ ok: true });
  }));

  return r;
}
