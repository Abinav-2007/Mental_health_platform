import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDate, fmtDateTime } from '../api';
import { Alert, Badge, Card, Empty, Field, Loading, Modal, Page, Select, TextArea } from '../ui';
import { CITIES } from '../../../shared/geo';
import { SignOutButton } from './Settings';

const TABS = ['Verification', 'Content', 'Events', 'Metrics', 'Data requests', 'Audit log'] as const;

export function AdminPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Verification');
  return (
    <Page title="Admin" actions={<SignOutButton />}>
      <p className="muted">Admins manage content, verification and operations. Admins cannot read journals, check-ins, chats, remarks or share packs. That rule is enforced by the app's access rules, not by encryption.</p>
      <div className="tabs" role="tablist" aria-label="Admin sections">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div role="tabpanel" aria-label={tab}>
        {tab === 'Verification' && <Verification />}
        {tab === 'Content' && <Content />}
        {tab === 'Events' && <Events />}
        {tab === 'Metrics' && <Metrics />}
        {tab === 'Data requests' && <Requests />}
        {tab === 'Audit log' && <Audit />}
      </div>
    </Page>
  );
}

function Verification() {
  const [pros, setPros] = useState<any[] | null>(null);
  const [sel, setSel] = useState<any>(null);
  const [f, setF] = useState({ status: 'verified', evidence_note: '', decision_note: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => api('/admin/pros').then((r) => setPros(r.pros));
  useEffect(() => { void load(); }, []);
  const decide = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await api(`/admin/pros/${sel.id}/decision`, { method: 'POST', body: f }); setSel(null); setMsg(`Decision recorded for ${sel.display_name}.`); await load(); }
    catch (x) { setErr(x as ApiError); }
  };
  if (!pros) return <Loading />;
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      <Card title="Professionals">
        {!pros.length ? <Empty><p>No professionals yet.</p></Empty> : <ul className="list">{pros.map((p) => (
          <li key={p.id}>
            <p><strong>{p.display_name}</strong> · {p.role_type.replace('_', ' ')} · {p.registry} · {p.registration_no} <Badge kind={p.verification_status === 'verified' ? 'good' : p.verification_status === 'rejected' ? 'bad' : 'warn'}>{p.verification_status}</Badge> {p.is_synthetic && <Badge>DEMO</Badge>}</p>
            {p.evidence_note && <p className="muted small">Evidence: {p.evidence_note}{p.decision_note ? ` · Note: ${p.decision_note}` : ''}{p.decided_at ? ` · ${fmtDate(p.decided_at)}` : ''}</p>}
            <button className="btn btn-small" onClick={() => { setSel(p); setF({ status: 'verified', evidence_note: '', decision_note: '' }); setErr(null); }}>Record decision</button>
          </li>
        ))}</ul>}
      </Card>
      <Modal open={!!sel} title={sel ? `Verify ${sel.display_name}` : ''} onClose={() => setSel(null)}>
        {sel && <form onSubmit={decide} noValidate>
          <p>Check the registration number <strong>{sel.registration_no}</strong> against the {sel.registry} register. In this demo the numbers are synthetic, so record that no real check was possible.</p>
          <Select label="Decision" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="verified">Verify</option><option value="rejected">Reject</option></Select>
          <TextArea label="Evidence checked" rows={2} value={f.evidence_note} onChange={(e) => setF({ ...f, evidence_note: e.target.value })} error={err?.fields.evidence_note} />
          <TextArea label="Note to the professional (optional)" rows={2} value={f.decision_note} onChange={(e) => setF({ ...f, decision_note: e.target.value })} />
          {err && !err.fields.evidence_note && <Alert kind="error">{err.message}</Alert>}
          <div className="row"><button className="btn btn-primary">Save decision</button><button type="button" className="btn" onClick={() => setSel(null)}>Cancel</button></div>
        </form>}
      </Modal>
    </>
  );
}

type FieldDef = { k: string; label: string; t: 'text' | 'area' | 'select' | 'bool' | 'tags'; opts?: string[] };
const GOAL_OPTS = ['sleep', 'stress', 'focus', 'relationships', 'mood', 'exercise', 'work', 'study'];
const CONTENT: Record<string, { title: string; fields: FieldDef[]; summary: (b: any) => string; empty: any }> = {
  quote: { title: 'Quotes', summary: (b) => `${b.text} (${b.tone})`, empty: { text: '', tone: 'cheerful', source: 'App library' },
    fields: [{ k: 'text', label: 'Quote', t: 'area' }, { k: 'tone', label: 'Tone (gentle quotes are used on hard days)', t: 'select', opts: ['cheerful', 'gentle'] }, { k: 'source', label: 'Source / attribution', t: 'text' }] },
  exercise: { title: 'Daily exercises', summary: (b) => `${b.title}: ${b.text}`, empty: { title: '', text: '', kind: 'prompt', goals: [], time: 'any', intensity: 'normal' },
    fields: [{ k: 'title', label: 'Title', t: 'text' }, { k: 'text', label: 'Instructions', t: 'area' }, { k: 'kind', label: 'Kind', t: 'select', opts: ['prompt', 'task'] },
      { k: 'goals', label: 'Goals', t: 'tags', opts: GOAL_OPTS }, { k: 'time', label: 'Time of day', t: 'select', opts: ['any', 'morning', 'afternoon', 'evening'] }, { k: 'intensity', label: 'Intensity', t: 'select', opts: ['gentle', 'normal'] }] },
  question: { title: 'Question bank', summary: (b) => `${b.text} [${b.topic}${b.sensitive ? ', sensitive' : ''}]`, empty: { text: '', topic: 'sleep', sensitive: false },
    fields: [{ k: 'text', label: 'Question (answered 1–5)', t: 'text' }, { k: 'topic', label: 'Topic', t: 'select', opts: ['study', 'work', 'sleep', 'family', 'relationships', 'health', 'money', 'exercise', 'mood', 'stress', 'focus'] },
      { k: 'sensitive', label: 'Sensitive (asked at most weekly)', t: 'bool' }] },
  sound: { title: 'Sounds and licences', summary: (b) => `${b.title} · ${b.licence}`, empty: { title: '', generator: 'white', licence: 'CC0 1.0 (generated)', licence_note: '' },
    fields: [{ k: 'title', label: 'Title', t: 'text' }, { k: 'generator', label: 'Generator', t: 'select', opts: ['white', 'pink', 'brown', 'waves', 'hum'] }, { k: 'licence', label: 'Licence', t: 'text' }, { k: 'licence_note', label: 'Licence record', t: 'area' }] },
};

function BodyForm({ defs, body, setBody, err }: { defs: FieldDef[]; body: any; setBody: (b: any) => void; err: ApiError | null }) {
  return <>{defs.map((d) => {
    const e = err?.fields[d.k];
    if (d.t === 'area') return <TextArea key={d.k} label={d.label} rows={3} value={body[d.k]} error={e} onChange={(x) => setBody({ ...body, [d.k]: x.target.value })} />;
    if (d.t === 'select') return <Select key={d.k} label={d.label} value={body[d.k]} error={e} onChange={(x) => setBody({ ...body, [d.k]: x.target.value })}>{d.opts!.map((o) => <option key={o}>{o}</option>)}</Select>;
    if (d.t === 'bool') return <label key={d.k} className="check"><input type="checkbox" checked={!!body[d.k]} onChange={(x) => setBody({ ...body, [d.k]: x.target.checked })} /> {d.label}</label>;
    if (d.t === 'tags') return <fieldset key={d.k}><legend>{d.label}</legend><div className="chips">{d.opts!.map((o) => <label key={o} className="check"><input type="checkbox" checked={body[d.k].includes(o)} onChange={(x) => setBody({ ...body, [d.k]: x.target.checked ? [...body[d.k], o] : body[d.k].filter((y: string) => y !== o) })} /> {o}</label>)}</div></fieldset>;
    return <Field key={d.k} label={d.label} value={body[d.k]} error={e} onChange={(x) => setBody({ ...body, [d.k]: x.target.value })} />;
  })}</>;
}

function Content() {
  const [type, setType] = useState('quote');
  const [items, setItems] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<null | { id?: string; body: any; active: boolean }>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState('');
  const cfg = CONTENT[type];
  const load = () => { setItems(null); api(`/admin/content?type=${type}`).then((r) => setItems(r.items)); };
  useEffect(load, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      if (edit!.id) await api(`/admin/content/${edit!.id}`, { method: 'PUT', body: { body: edit!.body, active: edit!.active } });
      else await api('/admin/content', { method: 'POST', body: { type, body: edit!.body } });
      setEdit(null); setMsg('Saved.'); load();
    } catch (x) { setErr(x as ApiError); }
  };
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      <div className="row">
        <Select label="Library" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(CONTENT).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}</Select>
        <button className="btn btn-primary" onClick={() => { setErr(null); setEdit({ body: structuredClone(cfg.empty), active: true }); }}>Add item</button>
      </div>
      <Card title={cfg.title}>
        {!items ? <Loading /> : !items.length ? <Empty><p>Empty library.</p></Empty> : <ul className="list">{items.map((it) => (
          <li key={it.id} className="row"><span>{cfg.summary(it.body)}</span> {!it.active && <Badge kind="warn">inactive</Badge>}
            <button className="btn btn-small" onClick={() => { setErr(null); setEdit({ id: it.id, body: { ...cfg.empty, ...it.body }, active: it.active }); }}>Edit</button></li>
        ))}</ul>}
      </Card>
      <Modal open={!!edit} title={edit?.id ? 'Edit item' : 'Add item'} onClose={() => setEdit(null)}>
        {edit && <form onSubmit={save} noValidate>
          {err && <Alert kind="error">{err.message}</Alert>}
          <BodyForm defs={cfg.fields} body={edit.body} setBody={(b) => setEdit({ ...edit, body: b })} err={err} />
          {edit.id && <label className="check"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label>}
          <div className="row"><button className="btn btn-primary">Save</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>}
      </Modal>
    </>
  );
}

const toLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

function Events() {
  const [list, setList] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => api('/admin/events').then((r) => setList(r.events));
  useEffect(() => { void load(); }, []);
  const blank = () => {
    const s = new Date(Date.now() + 7 * 86400_000);
    return { title: '', description: '', category: 'community', city: 'Chennai', venue: '', lat: 13.0827, lng: 80.2707, starts_at: toLocal(s.toISOString()), ends_at: toLocal(new Date(s.getTime() + 7200_000).toISOString()),
      source_url: 'https://', last_verified: new Date().toISOString().slice(0, 10), expires_at: toLocal(new Date(s.getTime() + 10800_000).toISOString()), sensitive: false };
  };
  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    const body = { ...edit, lat: Number(edit.lat), lng: Number(edit.lng), starts_at: new Date(edit.starts_at).toISOString(), ends_at: new Date(edit.ends_at).toISOString(), expires_at: new Date(edit.expires_at).toISOString() };
    delete body.id; delete body.created_at; delete body.expired;
    try {
      if (edit.id) await api(`/admin/events/${edit.id}`, { method: 'PUT', body }); else await api('/admin/events', { method: 'POST', body });
      setEdit(null); setMsg('Event saved.'); await load();
    } catch (x) { setErr(x as ApiError); }
  };
  const set = (k: string) => (e: { target: { value: string } }) => setEdit({ ...edit, [k]: e.target.value });
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      <button className="btn btn-primary" onClick={() => { setErr(null); setEdit(blank()); }}>Add event</button>
      <Card title="Events">
        {!list ? <Loading /> : <ul className="list">{list.map((ev) => (
          <li key={ev.id}><p><strong>{ev.title}</strong> · {ev.city} · {fmtDateTime(ev.starts_at)} {ev.expired ? <Badge kind="warn">expired (hidden)</Badge> : <Badge kind="good">listed</Badge>} {ev.sensitive && <Badge>sensitive</Badge>}</p>
            <p className="muted small">Verified {fmtDate(ev.last_verified)} · expires {fmtDateTime(ev.expires_at)} · <a href={ev.source_url} target="_blank" rel="noopener noreferrer">source</a></p>
            <div className="row">
              <button className="btn btn-small" onClick={() => { setErr(null); setEdit({ ...ev, starts_at: toLocal(ev.starts_at), ends_at: toLocal(ev.ends_at), expires_at: toLocal(ev.expires_at), last_verified: ev.last_verified }); }}>Edit</button>
              {!ev.expired && <button className="btn btn-small" onClick={async () => { await api(`/admin/events/${ev.id}/expire`, { method: 'POST' }); setMsg('Event expired and hidden from users.'); await load(); }}>Expire now</button>}
            </div></li>
        ))}</ul>}
      </Card>
      <Modal open={!!edit} title={edit?.id ? 'Edit event' : 'Add event'} onClose={() => setEdit(null)}>
        {edit && <form onSubmit={save} noValidate>
          {err && <Alert kind="error">{err.message}</Alert>}
          <Field label="Title" value={edit.title} onChange={set('title')} error={err?.fields.title} />
          <TextArea label="Description" rows={2} value={edit.description} onChange={set('description')} error={err?.fields.description} />
          <div className="grid2">
            <Select label="Category" value={edit.category} onChange={set('category')}>{['cultural', 'religious', 'anti_narcotics', 'mental_health', 'community', 'wellness'].map((c) => <option key={c}>{c}</option>)}</Select>
            <Select label="City" value={edit.city} onChange={(e) => { const c = CITIES.find((x) => x.name === e.target.value); setEdit({ ...edit, city: e.target.value, lat: c?.lat ?? edit.lat, lng: c?.lng ?? edit.lng }); }}>{CITIES.map((c) => <option key={c.name}>{c.name}</option>)}</Select>
            <Field label="Latitude" type="number" step="0.0001" value={edit.lat} onChange={set('lat')} error={err?.fields.lat} />
            <Field label="Longitude" type="number" step="0.0001" value={edit.lng} onChange={set('lng')} error={err?.fields.lng} />
          </div>
          <Field label="Venue" value={edit.venue} onChange={set('venue')} error={err?.fields.venue} />
          <div className="grid2">
            <Field label="Starts" type="datetime-local" value={edit.starts_at} onChange={set('starts_at')} />
            <Field label="Ends" type="datetime-local" value={edit.ends_at} onChange={set('ends_at')} error={err?.fields.ends_at} />
            <Field label="Listing expires" type="datetime-local" value={edit.expires_at} onChange={set('expires_at')} />
            <Field label="Last verified" type="date" value={edit.last_verified} onChange={set('last_verified')} />
          </div>
          <Field label="Source link" type="url" value={edit.source_url} onChange={set('source_url')} error={err?.fields.source_url} />
          <label className="check"><input type="checkbox" checked={edit.sensitive} onChange={(e) => setEdit({ ...edit, sensitive: e.target.checked })} /> Sensitive category (no attendance recorded)</label>
          <div className="row"><button className="btn btn-primary">Save</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>}
      </Modal>
    </>
  );
}

function Metrics() {
  const [m, setM] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/admin/metrics').then(setM).catch((e: ApiError) => setErr(e.message)); }, []);
  if (err) return <Alert kind="error">{err}</Alert>;
  if (!m) return <Loading />;
  const tiles: [string, string | number][] = [['Users', m.users], ['Professionals', m.professionals], ['Weekly active users', m.weekly_active], ['Check-ins (7 days)', m.checkins_7d],
    ['Check-ins skipped', m.checkin_skip_share === null ? '—' : `${m.checkin_skip_share}%`], ['Journal entries (7 days)', m.journal_entries_7d], ['Active share packs', m.share_packs.active]];
  return (
    <>
      <div className="tiles stats">{tiles.map(([k, v]) => <div key={k} className="tile"><span className="muted small">{k}</span><strong className="stat">{v}</strong></div>)}</div>
      <div className="grid">
        <Card title="Bookings by status">{!m.bookings.length ? <p className="muted">None.</p> : <ul>{m.bookings.map((b: any) => <li key={b.status}>{b.status.replace(/_/g, ' ')}: {b.n}</li>)}</ul>}</Card>
        <Card title="AI gateway calls (7 days)">{!m.ai_calls_7d.length ? <p className="muted">No AI gateway activity.</p> : <ul>{m.ai_calls_7d.map((a: any) => <li key={a.outcome}>{a.outcome.replace(/_/g, ' ')}: {a.n}</li>)}</ul>}</Card>
      </div>
      <p className="muted small">{m.note} No content is ever shown here.</p>
    </>
  );
}

function Requests() {
  const [list, setList] = useState<any[] | null>(null);
  const [sel, setSel] = useState<any>(null);
  const [f, setF] = useState({ status: 'in_progress', resolution_note: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const load = () => api('/admin/data-requests').then((r) => setList(r.requests));
  useEffect(() => { void load(); }, []);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try { await api(`/admin/data-requests/${sel.id}`, { method: 'POST', body: f }); setSel(null); await load(); } catch (x) { setErr(x as ApiError); }
  };
  if (!list) return <Loading />;
  return (
    <>
      <Card title="Data-rights requests and grievances">
        {!list.length ? <Empty><p>No requests.</p></Empty> : <ul className="list">{list.map((r) => (
          <li key={r.id}><p><strong>{r.type}</strong> from {r.email} ({r.role}) · {fmtDate(r.created_at)} <Badge kind={r.status === 'resolved' ? 'good' : 'warn'}>{r.status.replace('_', ' ')}</Badge></p>
            {r.note && <p className="small">Note from requester: {r.note}</p>}
            {r.resolution_note && <p className="muted small">Resolution: {r.resolution_note}</p>}
            <button className="btn btn-small" onClick={() => { setSel(r); setF({ status: r.status === 'open' ? 'in_progress' : r.status, resolution_note: r.resolution_note ?? '' }); setErr(null); }}>Update</button></li>
        ))}</ul>}
        <p className="muted small">Self-service export and deletion are always available to users in Settings; this workflow handles anything else.</p>
      </Card>
      <Modal open={!!sel} title="Update request" onClose={() => setSel(null)}>
        {sel && <form onSubmit={save} noValidate>
          <Select label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="open">open</option><option value="in_progress">in progress</option><option value="resolved">resolved</option></Select>
          <TextArea label="Resolution note" rows={3} value={f.resolution_note} onChange={(e) => setF({ ...f, resolution_note: e.target.value })} error={err?.fields.resolution_note} />
          {err && !err.fields.resolution_note && <Alert kind="error">{err.message}</Alert>}
          <div className="row"><button className="btn btn-primary">Save</button><button type="button" className="btn" onClick={() => setSel(null)}>Cancel</button></div>
        </form>}
      </Modal>
    </>
  );
}

function Audit() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { api('/admin/audit?limit=200').then((r) => setList(r.entries)); }, []);
  if (!list) return <Loading />;
  return (
    <Card title="Audit log (latest 200, content-free)">
      <div className="table-wrap"><table className="table small">
        <thead><tr><th scope="col">When</th><th scope="col">Actor role</th><th scope="col">Action</th><th scope="col">Target</th></tr></thead>
        <tbody>{list.map((a) => <tr key={a.id}><td>{fmtDateTime(a.created_at)}</td><td>{a.actor_role ?? 'system'}</td><td>{a.action}</td><td>{a.target_type ?? ''} {a.target_id ? a.target_id.slice(0, 8) : ''}</td></tr>)}</tbody>
      </table></div>
    </Card>
  );
}
