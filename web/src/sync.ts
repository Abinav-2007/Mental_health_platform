// Sync engine (F10): push the outbox (idempotent by change_id), then pull changes since the last cursor.
import { api, ApiError } from './api';
import type { LocalStore } from './local';

export interface Conflict { id: string; record_id: string; kind: string; data: any; reason: 'edited_elsewhere' | 'deleted_elsewhere'; server_data: any | null; created_at: string }
export interface SyncState {
  online: boolean;
  syncing: boolean;
  pending: number;
  conflicts: Conflict[];
  errors: string[];
  notices: string[];
  lastSync: string | null;
  version: number; // bumps whenever local data changes, so views can reload
}

type Listener = (s: SyncState) => void;

export class SyncEngine {
  // Starts as 'syncing' so the UI never claims "Synced" before the outbox has been counted and pushed.
  state: SyncState = { online: navigator.onLine, syncing: true, pending: 0, conflicts: [], errors: [], notices: [], lastSync: null, version: 0 };
  private listeners = new Set<Listener>();
  private inFlight = new Set<string>();
  private running: Promise<void> | null = null;
  private timer: number | undefined;
  private stopped = false;
  private again = false; // a change arrived while a run was in flight
  private onOnline = () => { this.set({ online: true }); void this.sync(); };
  private onOffline = () => this.set({ online: false });

  constructor(public store: LocalStore) {}

  subscribe(l: Listener) { this.listeners.add(l); l(this.state); return () => { this.listeners.delete(l); }; }
  private set(p: Partial<SyncState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l(this.state)); }
  private bump() { this.set({ version: this.state.version + 1 }); }

  async start() {
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    this.timer = window.setInterval(() => void this.sync(), 30_000);
    this.set({ pending: await this.store.outboxCount() });
    if (!navigator.onLine) this.set({ syncing: false, online: false });
    await this.sync();
  }
  stop() {
    this.stopped = true;
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
    clearInterval(this.timer);
  }

  async write(kind: string, id: string, data: unknown) {
    await this.store.queue(kind, id, data, false, this.inFlight);
    this.set({ pending: await this.store.outboxCount() });
    this.bump();
    void this.sync();
  }
  async remove(kind: string, id: string) {
    await this.store.queue(kind, id, undefined, true, this.inFlight);
    this.set({ pending: await this.store.outboxCount() });
    this.bump();
    void this.sync();
  }
  dismiss(kind: 'errors' | 'notices') { this.set({ [kind]: [] }); }

  sync(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) { this.again = false; void this.sync(); }
    });
    return this.running;
  }

  private async run() {
    if (!navigator.onLine) { this.set({ online: false }); return; }
    this.set({ syncing: true });
    try {
      const out = await this.store.outbox();
      let fullRefresh = false;
      const errors: string[] = [];
      const notices: string[] = [];
      for (let i = 0; i < out.length; i += 100) {
        const batch = out.slice(i, i + 100);
        batch.forEach((o) => this.inFlight.add(o.change_id));
        // A record with unsent edits only advances its local rev through this device's own accepted changes
        // (pull skips pending records), so the newer of the two is the right base: no false conflicts when an
        // edit was queued while an earlier change to the same record was in flight.
        for (const o of batch) if (!o.deleted) o.base_rev = Math.max(o.base_rev, (await this.store.get(o.id))?.rev ?? 0);
        const { results } = await api<{ results: any[] }>('/sync/push', {
          method: 'POST',
          body: { changes: batch.map((o) => ({ change_id: o.change_id, id: o.id, kind: o.kind, base_rev: o.base_rev, deleted: o.deleted, data: o.data })) },
        });
        for (const r of results) {
          const o = batch.find((b) => b.change_id === r.change_id)!;
          await this.store.dropOutbox(o.change_id);
          this.inFlight.delete(o.change_id);
          if (r.status === 'applied' || r.status === 'duplicate') {
            if (r.rev) { await this.store.rebase(o.id, o.base_rev, r.rev); await this.store.markSynced(o.id, r.rev); }
            if (r.affected_packs) notices.push(`The deleted item was part of ${r.affected_packs} active share pack(s). The professional keeps that snapshot until it expires unless you revoke it in Sessions.`);
          } else if (r.status === 'conflict') {
            fullRefresh = true;
          } else {
            fullRefresh = true;
            errors.push(`A ${o.kind.replace('_', ' ')} change could not be saved: ${r.error}`);
          }
        }
      }
      if (fullRefresh) await this.store.setMeta('cursor', 0);
      await this.pull();
      this.set({
        online: navigator.onLine, lastSync: new Date().toISOString(), pending: await this.store.outboxCount(),
        errors: [...this.state.errors, ...errors], notices: [...this.state.notices, ...notices],
      });
      this.bump();
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) this.set({ online: false });
      else if (!(e instanceof ApiError && e.status === 401)) this.set({ errors: [...this.state.errors, `Sync failed: ${(e as Error).message.replace(/\.$/, '')}. Your changes are kept on this device and will be retried.`] });
    } finally {
      this.inFlight.clear();
      this.set({ syncing: false });
    }
  }

  private async pull() {
    const since = (await this.store.meta<number>('cursor')) ?? 0;
    const res = await api<{ records: any[]; tombstones: any[]; conflicts: Conflict[]; cursor: number }>(`/sync/pull?since=${since}`);
    if (since === 0) {
      // Full refresh: drop local copies the server no longer has (except unsynced ones).
      const ids = new Set(res.records.map((r) => r.id));
      for (const kind of ['journal', 'checkin', 'habit', 'habit_tick', 'activity_log', 'thought_record']) {
        for (const r of await this.store.all(kind)) if (!ids.has(r.id) && !(await this.store.hasPending(r.id))) await this.store.removeRecord(r.id);
      }
    }
    for (const r of res.records) {
      if (await this.store.hasPending(r.id)) continue; // local unsynced edit wins locally until pushed
      await this.store.putRecord({ id: r.id, kind: r.kind, rev: r.rev, data: r.data, pending: false, updated_at: r.updated_at });
    }
    for (const t of res.tombstones) if (!(await this.store.hasPending(t.id))) await this.store.removeRecord(t.id);
    await this.store.setMeta('cursor', res.cursor);
    this.set({ conflicts: res.conflicts });
  }

  async resolve(conflictId: string, choice: 'mine' | 'server') {
    await api(`/sync/conflicts/${conflictId}/resolve`, { method: 'POST', body: { choice } });
    await this.store.setMeta('cursor', 0);
    await this.sync();
  }
}
