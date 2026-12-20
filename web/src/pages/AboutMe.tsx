import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, fmtDate } from '../api';
import { useSyncState } from '../session';
import { Alert, Badge, Card, Empty, Field, Loading, Page, Select } from '../ui';

export function AboutMePage() {
  const st = useSyncState();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [nl, setNl] = useState('');
  const [nt, setNt] = useState('');
  const [addErr, setAddErr] = useState<ApiError | null>(null);
  const load = () => api('/profile').then(setD).catch((e: ApiError) => setErr(e.message));
  useEffect(() => { if (st?.online) void load(); }, [st?.online, st?.version]);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setMsg(ok); setEditing(null); await load(); } catch (e) { setErr((e as ApiError).message); }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault(); setAddErr(null);
    try { await api('/profile', { method: 'POST', body: { label: nl, topic: nt || null } }); setNl(''); setNt(''); setMsg('Added.'); await load(); }
    catch (x) { setAddErr(x as ApiError); }
  };
  if (!st?.online && !d) return <Page title="About me"><Alert kind="warn">About me needs a connection.</Alert></Page>;
  return (
    <Page title="About me">
      <p className="muted">Everything here comes from you or from reflections you asked for. Each item shows its source. Your edits always win over what the app inferred, and removed topics are never inferred again.</p>
      {err && <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>}
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {!d ? <Loading /> : (
        <>
          <Card title="Items">
            {!d.items.length ? <Empty><p>Nothing yet. Use "Reflect on this" on a journal entry, or add something yourself below.</p></Empty> : (
              <ul className="list">{d.items.map((it: any) => (
                <li key={it.id} className="profile-item">
                  {editing === it.id ? (
                    <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void act(() => api(`/profile/${it.id}`, { method: 'PATCH', body: { label } }), 'Updated. Your wording now takes priority.'); }}>
                      <Field label="Edit statement" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} />
                      <button className="btn btn-small btn-primary">Save</button>
                      <button type="button" className="btn btn-small" onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <p><strong>{it.label}</strong> <Badge kind={it.status === 'confirmed' ? 'good' : 'neutral'}>{it.status === 'possible' ? 'possible' : 'confirmed'}</Badge></p>
                      <p className="muted small">
                        {it.origin === 'user' ? 'Added by you.' : `From ${it.sources.length} journal entr${it.sources.length === 1 ? 'y' : 'ies'}: `}
                        {it.sources.slice(0, 5).map((s: any, i: number) => <span key={s.id}>{i ? ', ' : ''}<Link to={`/journal/${s.id}`}>{s.title || 'Untitled'} ({fmtDate(s.written_at)})</Link></span>)}
                      </p>
                      <div className="row">
                        {it.status === 'possible' && <button className="btn btn-small" onClick={() => void act(() => api(`/profile/${it.id}`, { method: 'PATCH', body: { status: 'confirmed' } }), 'Confirmed.')}>That's right</button>}
                        <button className="btn btn-small" onClick={() => { setEditing(it.id); setLabel(it.label); }}>Edit</button>
                        <button className="btn btn-small btn-danger" onClick={() => void act(() => api(`/profile/${it.id}`, { method: 'DELETE' }), 'Removed. It will not be inferred again.')} aria-label={`Remove ${it.label}`}>Remove</button>
                      </div>
                    </>
                  )}
                </li>
              ))}</ul>
            )}
          </Card>
          <Card title="Add something about yourself">
            <form onSubmit={add} noValidate>
              <Field label="Statement" value={nl} onChange={(e) => setNl(e.target.value)} error={addErr?.fields.label} maxLength={120} hint='For example: "Mornings are my best time".' />
              <Select label="Related topic (optional; used to pick check-in questions)" value={nt} onChange={(e) => setNt(e.target.value)}>
                <option value="">None</option>
                {Object.entries(d.topics).map(([k, v]) => <option key={k} value={k}>{String(v)}</option>)}
              </Select>
              {addErr && !addErr.fields.label && <Alert kind="error">{addErr.message}</Alert>}
              <button className="btn btn-primary">Add</button>
            </form>
          </Card>
        </>
      )}
    </Page>
  );
}
