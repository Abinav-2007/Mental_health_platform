// On-device store (IndexedDB): offline copy + outbox. Record bodies are encrypted at rest with a per-user key
// that is removed at sign-out, so kept data is unreadable until the same account signs in again (W7).
import { openDB, deleteDB, type IDBPDatabase } from 'idb';

export interface LocalRecord { id: string; kind: string; rev: number; data: any; pending: boolean; updated_at?: string }
export interface OutboxItem { change_id: string; id: string; kind: string; base_rev: number; deleted: boolean; data?: any; queued_at: string }
interface Stored { id: string; kind: string; rev: number; pending: boolean; enc: ArrayBuffer; iv: Uint8Array; updated_at?: string }
interface StoredOut { change_id: string; id: string; kind: string; base_rev: number; deleted: boolean; enc: ArrayBuffer | null; iv: Uint8Array | null; queued_at: string }

const dbName = (userId: string) => `mh-local-${userId}`;

export class LocalStore {
  private constructor(private db: IDBPDatabase, private key: CryptoKey | null, public userId: string) {}

  static async open(userId: string, rawKey?: string): Promise<LocalStore> {
    const db = await openDB(dbName(userId), 1, {
      upgrade(d) {
        d.createObjectStore('records', { keyPath: 'id' }).createIndex('kind', 'kind');
        d.createObjectStore('outbox', { keyPath: 'change_id' });
        d.createObjectStore('meta');
      },
    });
    if (rawKey) await db.put('meta', rawKey, 'key');
    const k = rawKey ?? ((await db.get('meta', 'key')) as string | undefined);
    const key = k ? await crypto.subtle.importKey('raw', Uint8Array.from(atob(k), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']) : null;
    return new LocalStore(db, key, userId);
  }

  get unlocked() { return this.key !== null; }

  private async enc(v: unknown) {
    if (!this.key) throw new Error('local data is locked');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, enc: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(v))) };
  }
  private async dec(enc: ArrayBuffer, iv: Uint8Array) {
    if (!this.key) throw new Error('local data is locked');
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, this.key, enc)));
  }

  async all(kind: string): Promise<LocalRecord[]> {
    const rows = (await this.db.getAllFromIndex('records', 'kind', kind)) as Stored[];
    return Promise.all(rows.map(async (r) => ({ id: r.id, kind: r.kind, rev: r.rev, pending: r.pending, updated_at: r.updated_at, data: await this.dec(r.enc, r.iv) })));
  }
  async get(id: string): Promise<LocalRecord | undefined> {
    const r = (await this.db.get('records', id)) as Stored | undefined;
    return r && { id: r.id, kind: r.kind, rev: r.rev, pending: r.pending, data: await this.dec(r.enc, r.iv) };
  }
  async putRecord(r: LocalRecord) {
    const { enc, iv } = await this.enc(r.data);
    await this.db.put('records', { id: r.id, kind: r.kind, rev: r.rev, pending: r.pending, updated_at: r.updated_at, enc, iv } satisfies Stored);
  }
  async removeRecord(id: string) { await this.db.delete('records', id); }

  // Queue a local change. A not-yet-sent change to the same record is replaced (coalesced) unless it is in flight.
  async queue(kind: string, id: string, data: unknown, deleted = false, inFlight: Set<string> = new Set()) {
    const existing = (await this.db.getAll('outbox')) as StoredOut[];
    const known = (await this.db.get('records', id)) as Stored | undefined;
    const prior = existing.find((o) => o.id === id && !inFlight.has(o.change_id));
    const base_rev = prior ? prior.base_rev : known?.rev ?? 0;
    if (prior) await this.db.delete('outbox', prior.change_id);
    const e = deleted ? { enc: null, iv: null } : await this.enc(data);
    await this.db.put('outbox', { change_id: crypto.randomUUID(), id, kind, base_rev, deleted, ...e, queued_at: new Date().toISOString() } satisfies StoredOut);
    if (deleted) await this.removeRecord(id);
    else await this.putRecord({ id, kind, rev: known?.rev ?? 0, data, pending: true, updated_at: new Date().toISOString() });
  }

  async outbox(): Promise<OutboxItem[]> {
    const rows = ((await this.db.getAll('outbox')) as StoredOut[]).sort((a, b) => a.queued_at.localeCompare(b.queued_at));
    return Promise.all(rows.map(async (o) => ({ ...o, data: o.enc && o.iv ? await this.dec(o.enc, o.iv) : undefined })));
  }
  async outboxCount() { return this.db.count('outbox'); }
  async dropOutbox(changeId: string) { await this.db.delete('outbox', changeId); }
  async rebase(recordId: string, fromRev: number, toRev: number) {
    for (const o of (await this.db.getAll('outbox')) as StoredOut[]) {
      if (o.id === recordId && o.base_rev === fromRev) await this.db.put('outbox', { ...o, base_rev: toRev });
    }
  }
  async markSynced(id: string, rev: number) {
    const r = (await this.db.get('records', id)) as Stored | undefined;
    const stillPending = ((await this.db.getAll('outbox')) as StoredOut[]).some((o) => o.id === id);
    if (r) await this.db.put('records', { ...r, rev, pending: stillPending });
  }
  async hasPending(id: string) { return ((await this.db.getAll('outbox')) as StoredOut[]).some((o) => o.id === id); }

  async meta<T>(k: string): Promise<T | undefined> { return this.db.get('meta', k); }
  async setMeta(k: string, v: unknown) { await this.db.put('meta', v, k); }
  // Device-only values that must be encrypted at rest (e.g. the trusted contact's number, N10).
  async secret<T>(k: string): Promise<T | undefined> {
    const v = (await this.db.get('meta', `secret:${k}`)) as { enc: ArrayBuffer; iv: Uint8Array } | undefined;
    return v && this.key ? this.dec(v.enc, v.iv) : undefined;
  }
  async setSecret(k: string, v: unknown) {
    if (v === null) await this.db.delete('meta', `secret:${k}`);
    else await this.db.put('meta', await this.enc(v), `secret:${k}`);
  }
  async clearRecords() { await this.db.clear('records'); }

  // Sign-out with unsynced changes kept: drop the key so the data is unreadable until the same account signs in.
  async lock() { await this.db.delete('meta', 'key'); await this.db.delete('meta', 'pin'); this.key = null; this.db.close(); }
  async destroy() { this.db.close(); await deleteDB(dbName(this.userId)); }
  close() { this.db.close(); }
}

export async function deleteLocal(userId: string) { await deleteDB(dbName(userId)); }
