import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDate, fmtDateTime } from '../api';
import { useSession } from '../session';
import { Alert, Badge, Card, Empty, Field, Loading, Modal, Page, Select, TextArea } from '../ui';
import { SignOutButton } from './Settings';

const STATUS_LABEL: Record<string, string> = { requested: 'Requested', confirmed: 'Confirmed', declined: 'Declined', cancelled_by_user: 'Cancelled by client', cancelled_by_pro: 'Cancelled by you', no_show: 'No-show', completed: 'Completed' };
const TABS = ['Sessions', 'Share packs', 'Availability', 'Profile'] as const;

function countdown(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'expired';
  const d = Math.floor(ms / 86400_000), h = Math.floor((ms % 86400_000) / 3600_000);
  return d ? `${d} day(s) ${h} h left` : `${h} h ${Math.floor((ms % 3600_000) / 60_000)} min left`;
}

export function ProPage() {
  const { me } = useSession();
  const [tab, setTab] = useState<(typeof TABS)[number]>('Sessions');
  const verified = me?.pro?.verification_status === 'verified';
  return (
    <Page title="Professional dashboard" actions={<SignOutButton />}>
      {!verified && <Alert kind="warn">Your profile is <strong>{me?.pro?.verification_status}</strong>. Clients can't find you and you can't confirm sessions until an admin verifies your registration.</Alert>}
      <p className="muted">You can see only clients who booked with you, and only what they put in an active share pack. There is no user search. Downloads are disabled.</p>
      <div className="tabs" role="tablist" aria-label="Sections">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div role="tabpanel" aria-label={tab}>
        {tab === 'Sessions' && <Sessions />}
        {tab === 'Share packs' && <Packs />}
        {tab === 'Availability' && <Availability />}
        {tab === 'Profile' && <Profile />}
      </div>
    </Page>
  );
}

function Sessions() {
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [notes, setNotes] = useState<any>(null);
  const load = () => api('/pro/bookings').then((r) => setList(r.bookings)).catch((e: ApiError) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  const set = async (id: string, status: string) => {
    setErr('');
    try { await api(`/pro/bookings/${id}/status`, { method: 'POST', body: { status } }); setMsg(`Session marked ${STATUS_LABEL[status].toLowerCase()}.`); await load(); }
    catch (e) { setErr((e as ApiError).message); }
  };
  if (!list) return err ? <Alert kind="error">{err}</Alert> : <Loading />;
  const groups: [string, any[]][] = [
    ['Requests', list.filter((b) => b.status === 'requested')],
    ['Upcoming', list.filter((b) => b.status === 'confirmed')],
    ['Past and closed', list.filter((b) => !['requested', 'confirmed'].includes(b.status))],
  ];
  return (
    <>
      {err && <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>}
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {groups.map(([title, items]) => (
        <Card key={title} title={`${title} (${items.length})`}>
          {!items.length ? <p className="muted">None.</p> : <ul className="list">{items.map((b) => (
            <li key={b.id}>
              <p><strong>{fmtDateTime(b.starts_at)}</strong> · {b.client_name} <Badge>{STATUS_LABEL[b.status]}</Badge> {b.active_packs > 0 && <Badge kind="good">{b.active_packs} active share pack(s)</Badge>}</p>
              <div className="row">
                {b.status === 'requested' && <><button className="btn btn-small btn-primary" onClick={() => void set(b.id, 'confirmed')}>Confirm</button><button className="btn btn-small" onClick={() => void set(b.id, 'declined')}>Decline</button></>}
                {b.status === 'confirmed' && <><button className="btn btn-small" onClick={() => void set(b.id, 'completed')}>Mark completed</button><button className="btn btn-small" onClick={() => void set(b.id, 'no_show')}>Mark no-show</button><button className="btn btn-small btn-danger" onClick={() => void set(b.id, 'cancelled_by_pro')}>Cancel</button></>}
                <button className="btn btn-small" onClick={() => setNotes(b)}>Remarks and notes</button>
              </div>
            </li>
          ))}</ul>}
        </Card>
      ))}
      <Modal open={!!notes} title="Remarks and notes" onClose={() => setNotes(null)}>{notes && <Remarks booking={notes} onClose={() => setNotes(null)} />}</Modal>
    </>
  );
}

function Remarks({ booking, onClose }: { booking: any; onClose: () => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const [body, setBody] = useState('');
  const [vis, setVis] = useState('pro_shared');
  const [err, setErr] = useState<ApiError | null>(null);
  const load = () => api(`/pro/bookings/${booking.id}/remarks`).then((r) => setList(r.remarks));
  useEffect(() => { void load(); }, [booking.id]);
  return (
    <>
      <p>{booking.client_name}, {fmtDateTime(booking.starts_at)}</p>
      {!list ? <Loading /> : !list.length ? <p className="muted">No remarks yet.</p> : (
        <ul className="list">{list.map((r) => <li key={r.id}><Badge kind={r.visibility === 'pro_shared' ? 'good' : 'neutral'}>{r.visibility === 'pro_shared' ? 'Shared with client' : 'Private note'}</Badge> {r.body} <span className="muted small">{fmtDate(r.created_at)}</span></li>)}</ul>
      )}
      <form onSubmit={async (e: FormEvent) => { e.preventDefault(); setErr(null); try { await api(`/pro/bookings/${booking.id}/remarks`, { method: 'POST', body: { body, visibility: vis } }); setBody(''); await load(); } catch (x) { setErr(x as ApiError); } }} noValidate>
        <Select label="Visibility" value={vis} onChange={(e) => setVis(e.target.value)}>
          <option value="pro_shared">Shared remark (the client sees it)</option>
          <option value="pro_private">Private professional note (only you)</option>
        </Select>
        <TextArea label="Remark" rows={3} value={body} onChange={(e) => setBody(e.target.value)} error={err?.fields.body ?? (err ? err.message : undefined)} maxLength={4000} />
        <p className="muted small">Professional remarks are never sent to AI. Rules for keeping private notes need legal review before real use.</p>
        <div className="row"><button className="btn btn-primary">Add</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
      </form>
    </>
  );
}

function Packs() {
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<any>(null);
  const [openErr, setOpenErr] = useState('');
  const load = () => api('/pro/share-packs').then((r) => setList(r.packs)).catch((e: ApiError) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  const view = async (id: string) => {
    setOpenErr('');
    try { setOpen((await api(`/pro/share-packs/${id}`)).pack); } catch (e) { setOpenErr((e as ApiError).message); await load(); }
  };
  if (!list) return err ? <Alert kind="error">{err}</Alert> : <Loading />;
  const active = list.filter((p) => p.active);
  const closed = list.filter((p) => !p.active);
  return (
    <>
      {openErr && <Alert kind="error" onClose={() => setOpenErr('')}>{openErr}</Alert>}
      <Card title={`Active share packs (${active.length})`}>
        {!active.length ? <Empty><p>No active share packs.</p></Empty> : <ul className="list">{active.map((p) => (
          <li key={p.id}><p><strong>{p.client_name}</strong> · {p.date_from} to {p.date_to} · {p.sections.join(', ')} <Badge kind="good">{countdown(p.expires_at)}</Badge></p>
            <button className="btn btn-small" onClick={() => void view(p.id)}>Open (read-only)</button></li>
        ))}</ul>}
      </Card>
      <Card title={`Expired or revoked (${closed.length})`}>
        {!closed.length ? <p className="muted">None.</p> : <ul className="list small">{closed.map((p) => <li key={p.id}>{p.client_name} · {p.date_from} to {p.date_to} · {p.revoked_at ? 'revoked by client' : new Date(p.expires_at) <= new Date() ? 'expired' : 'sharing turned off by client'}</li>)}</ul>}
      </Card>
      <Modal open={!!open} title={open ? `Share pack from ${open.client_name}` : ''} onClose={() => setOpen(null)}>
        {open && <div className="no-print" onCopy={(e) => e.preventDefault()}>
          <p className="muted small">Frozen snapshot made {fmtDateTime(open.created_at)}. Access ends {fmtDateTime(open.expires_at)}. This view is logged and the client can see when you opened it.</p>
          {open.snapshot.weekly_report && <Card title="Weekly report" headingLevel={3}>{open.snapshot.weekly_report.text.map((t: string, i: number) => <p key={i}>{t}</p>)}</Card>}
          {open.snapshot.checkins && <Card title="Check-ins" headingLevel={3}>
            <table className="table"><thead><tr><th scope="col">Day</th><th scope="col">Mood</th><th scope="col">Energy</th><th scope="col">Stress</th><th scope="col">Anxiety</th><th scope="col">Motivation</th></tr></thead>
              <tbody>{open.snapshot.checkins.map((c: any) => <tr key={c.day}><th scope="row">{c.day}</th><td>{c.mood}</td><td>{c.energy}</td><td>{c.stress}</td><td>{c.anxiety}</td><td>{c.motivation}</td></tr>)}</tbody></table>
          </Card>}
          {open.snapshot.journal && <Card title="Journal entries" headingLevel={3}>{open.snapshot.journal.map((j: any, i: number) => <div key={i}><h4>{fmtDate(j.written_at)} · {j.title || 'Untitled'}</h4><p className="pre">{j.body}</p></div>)}</Card>}
          {open.snapshot.thought_records && <Card title="Guided discovery" headingLevel={3}>{open.snapshot.thought_records.map((t: any, i: number) => <p key={i}>{t.day}: {t.situation} → {t.thought} → {t.alternative}</p>)}</Card>}
          {open.snapshot.remarks && <Card title="Client's remarks" headingLevel={3}>{open.snapshot.remarks.map((r: any, i: number) => <p key={i}>{r.body}</p>)}</Card>}
          <button className="btn" onClick={() => setOpen(null)}>Close</button>
        </div>}
      </Modal>
    </>
  );
}

function Availability() {
  const [slots, setSlots] = useState<any[] | null>(null);
  const [start, setStart] = useState('');
  const [dur, setDur] = useState(50);
  const [err, setErr] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => api('/pro/slots').then((r) => setSlots(r.slots));
  useEffect(() => { void load(); }, []);
  const add = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    if (!start) { setErr(new ApiError(400, 'Choose a date and time.', { starts_at: ['Choose a date and time.'] })); return; }
    try { await api('/pro/slots', { method: 'POST', body: { starts_at: new Date(start).toISOString(), duration_min: dur } }); setMsg('Slot added.'); setStart(''); await load(); }
    catch (x) { setErr(x as ApiError); }
  };
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      <Card title="Add a slot">
        <form onSubmit={add} className="grid2" noValidate>
          <Field label="Starts" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} error={err?.fields.starts_at} />
          <Select label="Length" value={dur} onChange={(e) => setDur(Number(e.target.value))}>{[30, 50, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select>
          {err && !err.fields.starts_at && <Alert kind="error">{err.message}</Alert>}
          <button className="btn btn-primary">Add slot</button>
        </form>
      </Card>
      <Card title="Your slots">
        {!slots ? <Loading /> : !slots.length ? <p className="muted">No slots.</p> : <ul className="list">{slots.map((s) => (
          <li key={s.id} className="row">{fmtDateTime(s.starts_at)} – {new Date(s.ends_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} <Badge kind={s.status === 'open' ? 'neutral' : 'good'}>{s.status}</Badge>
            {s.status === 'open' && <button className="btn btn-small" onClick={async () => { await api(`/pro/slots/${s.id}`, { method: 'DELETE' }).catch(() => {}); await load(); }}>Remove</button>}</li>
        ))}</ul>}
      </Card>
    </>
  );
}

function Profile() {
  const { refresh } = useSession();
  const [p, setP] = useState<any>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/pro/profile').then((r) => setP(r.profile)); }, []);
  if (!p) return <Loading />;
  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      const r = await api('/pro/profile', { method: 'PUT', body: { bio: p.bio, languages: p.languages, role_type: p.role_type, registration_no: p.registration_no } });
      setMsg(r.reverify ? 'Saved. Because your credentials changed, your profile is pending verification again.' : 'Profile saved.');
      await refresh();
      setP((await api('/pro/profile')).profile);
    } catch (x) { setErr(x as ApiError); }
  };
  return (
    <Card title="Profile">
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {err && <Alert kind="error">{err.message}</Alert>}
      <p>Verification: <Badge kind={p.verification_status === 'verified' ? 'good' : p.verification_status === 'rejected' ? 'bad' : 'warn'}>{p.verification_status}</Badge> {p.decision_note && <span className="muted">Admin note: {p.decision_note}</span>}</p>
      <form onSubmit={save} noValidate>
        <Select label="Role" value={p.role_type} onChange={(e) => setP({ ...p, role_type: e.target.value })}>
          <option value="psychiatrist">Psychiatrist (NMC / State Medical Council)</option>
          <option value="clinical_psychologist">Clinical psychologist (RCI)</option>
          <option value="counsellor">Counsellor</option>
        </Select>
        <Field label="Registration number" value={p.registration_no} onChange={(e) => setP({ ...p, registration_no: e.target.value })} error={err?.fields.registration_no} />
        <Field label="Languages" value={p.languages} onChange={(e) => setP({ ...p, languages: e.target.value })} error={err?.fields.languages} />
        <TextArea label="Bio" rows={3} value={p.bio} onChange={(e) => setP({ ...p, bio: e.target.value })} maxLength={600} />
        <button className="btn btn-primary">Save profile</button>
      </form>
      <hr />
      <p><a href="/me/settings">Export your data, data requests and account deletion</a></p>
    </Card>
  );
}
