import type { Db } from './db/pool.js';

// Active share packs whose frozen snapshot includes this record (W5).
export async function packsIncluding(db: Db, userId: string, recordId: string) {
  const { rows } = await db.query(
    `select sp.id, sp.expires_at, u.display_name as pro_name,
            exists (select 1 from share_pack_views v where v.pack_id = sp.id) as viewed
       from share_packs sp join users u on u.id = sp.pro_id
      where sp.user_id = $1 and $2 = any(sp.source_record_ids) and sp.revoked_at is null and sp.expires_at > now()`,
    [userId, recordId],
  );
  return rows;
}

// Deleting a record deletes everything derived from it (reflections, profile sources via FK cascade),
// then any inferred About-me item left with no source. Leaves a content-free tombstone for other devices.
export async function deleteRecord(db: Db, userId: string, recordId: string, kind: string) {
  await db.query('delete from records where id = $1 and user_id = $2', [recordId, userId]);
  await db.query(
    `delete from profile_items p where p.user_id = $1 and p.origin = 'inferred'
       and not exists (select 1 from profile_item_sources s where s.profile_item_id = p.id)`,
    [userId],
  );
  await db.query(
    `insert into tombstones (record_id, user_id, kind) values ($1, $2, $3)
       on conflict (record_id) do update set deleted_at = now(), seq = nextval('sync_seq')`,
    [recordId, userId, kind],
  );
}
