import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { addDays, api, ApiError, fmtDate, fmtDateTime, todayLocal } from '../api';
import { useLocal, useSession, useSyncState } from '../session';
import { Alert, Badge, Card, Empty, Field, Loading, Modal, Page, TextArea } from '../ui';

const ROLE: Record<string, string> = { psychiatrist: 'Psychiatrist (medical doctor, can prescribe)', clinical_psychologist: 'Clinical psychologist', counsellor: 'Counsellor' };
const STATUS: Record<string, [string, 'neutral' | 'good' | 'warn' | 'bad']> = {
  requested: ['Requested', 'neutral'], confirmed: ['Confirmed', 'good'], declined: ['Declined', 'bad'], cancelled_by_user: ['Cancelled by you', 'warn'],
  cancelled_by_pro: ['Cancelled by professional', 'warn'], no_show: ['No-show', 'bad'], completed: ['Completed', 'good'],
};
const SECTIONS: [string, string][] = [['checkins', 'Check-in scores'], ['weekly_report', 'Weekly report'], ['journal', 'Selected journal entries'], ['thought_records', 'Guided discovery worksheets'], ['remarks', 'My remarks for this session']];

export function SessionsPage() {
  const { me } = useSession();
  const st = useSyncState();
  const [pros, setPros] = useState<any[] | null>(null);
  const [bookings, setBookings] = useState<any[] | null>(null);
  const [packs, setPacks] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [shareFor, setShareFor] = useState<any>(null);
  const [repeatOf, setRepeatOf] = useState<any>(null);
  const load = async () => {
    try {
      const [p, b, s] = await Promise.all([api('/pros'), api('/bookings'), api('/share-packs')]);
      setPros(p.pros); setBookings(b.bookings); setPacks(s.packs);
    } catch (e) { setErr((e as ApiError).message); }
  };
  useEffect(() => { if (st?.online) void load(); }, [st?.online]);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setErr('');
    try { await fn(); setMsg(ok); await load(); } catch (e) { setErr((e as ApiError).message); }
  };
  if (!st?.online && !bookings) return <Page title="Professional sessions"><Alert kind="warn">Sessions need a connection.</Alert></Page>;

  const book = (slotId: string, repeat?: string) => run(() => api('/bookings', { method: 'POST', body: { slot_id: slotId, repeat_of: repeat } }), 'Session requested. The professional will confirm or decline it.');

  return (
    <Page title="Professional sessions">
      <Alert kind="info">Booking is optional. All professionals here are synthetic DEMO profiles. There are no payments and no messaging between sessions: nobody is monitoring messages.</Alert>
      {err && <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>}
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {!bookings || !pros || !packs ? <Loading /> : (
        <>
          <Card title="My sessions">
            {!bookings.length ? <Empty><p>No sessions yet. You can request one below.</p></Empty> : (
              <ul className="list">{bookings.map((b) => {
                const bp = packs.filter((p) => p.booking_id === b.id);
                return (
                  <li key={b.id} className="booking">
                    <p><strong>{fmtDateTime(b.starts_at)}</strong> with {b.pro_name} <span className="muted">({ROLE[b.role_type]})</span> <Badge kind={STATUS[b.status][1]}>{STATUS[b.status][0]}</Badge></p>
                    <div className="row">
                      {['requested', 'confirmed'].includes(b.status) && <button className="btn btn-small" onClick={() => void run(() => api(`/bookings/${b.id}/cancel`, { method: 'POST' }), 'Session cancelled.')}>Cancel session</button>}
                      {['requested', 'confirmed', 'completed'].includes(b.status) && <button className="btn btn-small" onClick={() => setShareFor(b)} disabled={!me?.consents.P4_sharing}>Create share pack</button>}
                      <button className="btn btn-small" onClick={() => setRepeatOf(b)}>Book again with {b.pro_name.split(' (')[0]}</button>
                    </div>
                    {!me?.consents.P4_sharing && <p className="muted small">To share, turn on "Sharing with professionals" in the <Link to="/me/consent">consent centre</Link>.</p>}
                    <Remarks booking={b} onChange={load} />
                    {bp.length > 0 && <PackList packs={bp} bookings={bookings} onRun={run} />}
                  </li>
                );
              })}</ul>
            )}
          </Card>
          <Card title="Available professionals">
            {!pros.length ? <Empty><p>No verified professionals yet.</p></Empty> : (
              <ul className="list">{pros.map((p) => (
                <li key={p.id}>
                  <p><strong>{p.display_name}</strong> <Badge kind="good">Verified by admin</Badge> {p.is_synthetic && <Badge kind="warn">DEMO</Badge>}</p>
                  <p>{ROLE[p.role_type]} · Registry: {p.registry} · Reg. no. {p.registration_no} {p.is_synthetic && '(DEMO)'}</p>
                  <p className="muted">{p.bio} Languages: {p.languages}.</p>
                  {!p.slots.length ? <p className="muted">No open slots.</p> : (
                    <details><summary>{p.slots.length} open slot(s)</summary>
                      <ul className="slots">{p.slots.slice(0, 10).map((s: any) => (
                        <li key={s.id}><button className="btn btn-small" onClick={() => void book(s.id)}>Request {fmtDateTime(s.starts_at)}</button></li>
                      ))}</ul>
                    </details>
                  )}
                </li>
              ))}</ul>
            )}
          </Card>
        </>
      )}
      <Modal open={!!repeatOf} title="Book again" onClose={() => setRepeatOf(null)}>
        {repeatOf && (() => {
          const p = pros?.find((x) => x.id === repeatOf.pro_id);
          return !p?.slots.length ? <p>No open slots with this professional right now.</p> : (
            <>
              <p>Pick a slot. Earlier share packs are not carried over unless you re-share them.</p>
              <ul className="slots">{p.slots.slice(0, 10).map((s: any) => <li key={s.id}><button className="btn btn-small" onClick={() => { setRepeatOf(null); void book(s.id, repeatOf.id); }}>{fmtDateTime(s.starts_at)}</button></li>)}</ul>
            </>
          );
        })()}
        <button className="btn" onClick={() => setRepeatOf(null)}>Close</button>
      </Modal>
      <Modal open={!!shareFor} title="Create a share pack" onClose={() => setShareFor(null)}>
        {shareFor && <ShareForm booking={shareFor} onDone={async () => { setShareFor(null); setMsg('Share pack created. The professional sees a frozen snapshot until it expires.'); await load(); }} />}
      </Modal>
    </Page>
  );
}

function Remarks({ booking, onChange }: { booking: any; onChange: () => void }) {
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const shared = booking.remarks.filter((r: any) => r.visibility === 'pro_shared');
  const mine = booking.remarks.filter((r: any) => r.visibility === 'user_private');
  return (
    <details>
      <summary>Remarks ({shared.length} from professional, {mine.length} yours)</summary>
      {shared.map((r: any) => <p key={r.id} className="remark"><strong>Professional:</strong> {r.body} <span className="muted small">{fmtDate(r.created_at)}</span></p>)}
      {mine.map((r: any) => <p key={r.id} className="remark mine"><strong>You (private):</strong> {r.body} <span className="muted small">{fmtDate(r.created_at)}</span></p>)}
      <form className="inline-form" onSubmit={async (e: FormEvent) => {
        e.preventDefault(); setErr('');
        try { await api(`/bookings/${booking.id}/remarks`, { method: 'POST', body: { body } }); setBody(''); onChange(); } catch (x) { setErr((x as ApiError).message); }
      }}>
        <TextArea label="Add a private remark (only you see it unless you add it to a share pack)" rows={2} value={body} onChange={(e) => setBody(e.target.value)} error={err} maxLength={2000} />
        <button className="btn btn-small" disabled={!body.trim()}>Save remark</button>
      </form>
    </details>
  );
}

function PackList({ packs, bookings, onRun }: { packs: any[]; bookings: any[]; onRun: (fn: () => Promise<unknown>, ok: string) => Promise<void> }) {
  const [reshare, setReshare] = useState<any>(null);
  return (
    <div className="packs">
      <h3>Share packs</h3>
      <ul className="list">{packs.map((p) => {
        const active = !p.revoked_at && new Date(p.expires_at) > new Date();
        const upcoming = bookings.filter((b) => b.pro_id === p.pro_id && ['requested', 'confirmed'].includes(b.status) && b.id !== p.booking_id);
        return (
          <li key={p.id}>
            <p>{p.date_from} to {p.date_to}: {p.sections.join(', ')} <Badge kind={active ? 'good' : 'neutral'}>{p.revoked_at ? 'Revoked' : active ? `Expires ${fmtDate(p.expires_at)}` : 'Expired'}</Badge>{p.reshared_from && <Badge>Re-shared</Badge>}</p>
            <p className="muted small">Viewed {p.views.length} time(s){p.views.length ? `: ${p.views.slice(0, 5).map((v: string) => fmtDateTime(v)).join(', ')}` : ''}.</p>
            <div className="row">
              {active && <button className="btn btn-small btn-danger" onClick={() => void onRun(() => api(`/share-packs/${p.id}/revoke`, { method: 'POST' }), 'Revoked. The professional can no longer open it.')}>Revoke</button>}
              {upcoming.length > 0 && <button className="btn btn-small" onClick={() => setReshare({ p, upcoming })}>Re-share for a new session</button>}
            </div>
          </li>
        );
      })}</ul>
      <Modal open={!!reshare} title="Re-share this snapshot" onClose={() => setReshare(null)}>
        {reshare && <><p>Choose the upcoming session. The same frozen snapshot is shared again with a new expiry.</p>
          <ul className="slots">{reshare.upcoming.map((b: any) => <li key={b.id}><button className="btn btn-small" onClick={() => { setReshare(null); void onRun(() => api(`/share-packs/${reshare.p.id}/reshare`, { method: 'POST', body: { booking_id: b.id } }), 'Re-shared.'); }}>{fmtDateTime(b.starts_at)}</button></li>)}</ul></>}
        <button className="btn" onClick={() => setReshare(null)}>Close</button>
      </Modal>
    </div>
  );
}

function ShareForm({ booking, onDone }: { booking: any; onDone: () => void }) {
  const today = todayLocal();
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);
  const [sections, setSections] = useState<string[]>(['checkins']);
  const [jids, setJids] = useState<string[]>([]);
  const [days, setDays] = useState(7);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const entries = useLocal(async (s) => (await s.all('journal')).filter((e) => !e.pending).sort((a, b) => b.data.written_at.localeCompare(a.data.written_at)));
  const inRange = entries?.filter((e) => e.data.written_at.slice(0, 10) >= from && e.data.written_at.slice(0, 10) <= to) ?? [];
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      await api('/share-packs', { method: 'POST', body: { booking_id: booking.id, date_from: from, date_to: to, sections, journal_ids: sections.includes('journal') ? jids : [], expires_days_after_session: days } });
      onDone();
    } catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate>
      <p>For {booking.pro_name}, session on {fmtDateTime(booking.starts_at)}.</p>
      {err && <Alert kind="error">{err.message}</Alert>}
      <div className="grid2">
        <Field label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} error={err?.fields.date_from} />
        <Field label="To" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} error={err?.fields.date_to} />
      </div>
      <fieldset><legend>What to include</legend>
        {SECTIONS.map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={sections.includes(k)} onChange={(e) => setSections(e.target.checked ? [...sections, k] : sections.filter((x) => x !== k))} /> {l}</label>)}
        {err?.fields.sections && <p className="field-error">{err.fields.sections.join(' ')}</p>}
      </fieldset>
      {sections.includes('journal') && (
        <fieldset><legend>Journal entries in this range ({inRange.length})</legend>
          {!inRange.length ? <p className="muted">No synced entries in this date range.</p> : inRange.slice(0, 30).map((e) => (
            <label key={e.id} className="check"><input type="checkbox" checked={jids.includes(e.id)} onChange={(x) => setJids(x.target.checked ? [...jids, e.id] : jids.filter((y) => y !== e.id))} /> {fmtDate(e.data.written_at)}: {e.data.title || 'Untitled'}</label>
          ))}
          {err?.fields.journal_ids && <p className="field-error">{err.fields.journal_ids.join(' ')}</p>}
        </fieldset>
      )}
      <Field label="Access ends this many days after the session" type="number" min={1} max={30} value={days} onChange={(e) => setDays(Number(e.target.value))} />
      <Alert kind="warn">The professional sees a frozen copy, read-only, with downloads disabled. A screenshot can't be prevented. Once viewed, it can't be un-seen, but you can revoke access at any time.</Alert>
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create share pack'}</button></div>
    </form>
  );
}
