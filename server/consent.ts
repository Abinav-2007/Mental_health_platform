import type { Db } from './db/pool.js';
import { CONSENT_PURPOSES } from '../shared/schemas.js';

export type LedgerPurpose = (typeof CONSENT_PURPOSES)[number] | 'AI_DISCLOSURE';

// Latest event per purpose wins; no event = not granted (private by default).
export async function currentConsents(db: Db, userId: string): Promise<Record<LedgerPurpose, boolean>> {
  const { rows } = await db.query(
    `select distinct on (purpose) purpose, granted from consent_events where user_id = $1 order by purpose, id desc`,
    [userId],
  );
  const out = { P1_journal_ai: false, P2_personalisation: false, P3_chat_ai: false, P4_sharing: false, AI_DISCLOSURE: false } as Record<LedgerPurpose, boolean>;
  for (const r of rows) out[r.purpose as LedgerPurpose] = r.granted;
  return out;
}

export async function hasConsent(db: Db, userId: string, purpose: LedgerPurpose): Promise<boolean> {
  const { rows } = await db.query(
    'select granted from consent_events where user_id = $1 and purpose = $2 order by id desc limit 1',
    [userId, purpose],
  );
  return rows[0]?.granted === true;
}

// The ledger version a record was created under = number of ledger entries at that moment.
export async function consentVersion(db: Db, userId: string): Promise<number> {
  const { rows } = await db.query('select count(*)::int as n from consent_events where user_id = $1', [userId]);
  return rows[0].n;
}

export async function recordConsent(db: Db, userId: string, purpose: LedgerPurpose, granted: boolean): Promise<void> {
  await db.query('insert into consent_events (user_id, purpose, granted) values ($1, $2, $3)', [userId, purpose, granted]);
}
