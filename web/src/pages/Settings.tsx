import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDate } from '../api';
import { useSession, useSyncState } from '../session';
import { Alert, Badge, Card, Field, Modal, Page, Select, TextArea } from '../ui';
import { PinSettings, REMINDER_TEXT } from '../lock';
import { GOALS } from '../../../shared/schemas';
import type { TrustedContact } from './Help';

export function SignOutButton() {
  const { store, signOut } = useSession();
  const st = useSyncState();
  const [ask, setAsk] = useState(false);
  const click = async () => {
    const pending = store ? await store.outboxCount() : 0;
    if (pending) setAsk(true); else await signOut('discard');
  };
  return (
    <>
      <button className="btn" onClick={() => void click()}>Sign out</button>
      <Modal open={ask} title="You have changes that haven't synced" onClose={() => setAsk(false)}>
        <p>{st?.pending} change(s) on this device have not reached the server yet{st?.online ? '' : ' because you are offline'}.</p>
        <div className="stack">
          <button className="btn btn-primary" onClick={() => setAsk(false)}>Stay signed in</button>
          <button className="btn" onClick={() => void signOut('keep')}>Sign out and keep them on this device (encrypted) until I sign in again</button>
          <button className="btn btn-danger" onClick={() => void signOut('discard')}>Sign out and discard them</button>
        </div>
        <p className="muted small">Kept changes are locked with a key that is removed at sign-out. Another account on this device cannot read them. Protection relies on the browser and is limited.</p>
      </Modal>
    </>
  );
}

function Goals() {
  const { me, refresh } = useSession();
  const [goals, setGoals] = useState<string[]>(me!.user.goals);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const save = async () => {
    try { await api('/goals', { method: 'PUT', body: { goals } }); await refresh(); setMsg('Goals saved. They shape your personalised questions and daily exercise.'); }
    catch (e) { setErr((e as ApiError).message); }
  };
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {err && <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>}
      <fieldset><legend>What would you like to work on?</legend>
        <div className="chips">{GOALS.map((g) => <label key={g} className="check"><input type="checkbox" checked={goals.includes(g)} onChange={(e) => setGoals(e.target.checked ? [...goals, g] : goals.filter((x) => x !== g))} /> {g}</label>)}</div>
      </fieldset>
      <button className="btn btn-primary" onClick={() => void save()}>Save goals</button>
    </>
  );
}

function TrustedContactForm() {
  const { store } = useSession();
  const [c, setC] = useState<TrustedContact | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  useEffect(() => { void store?.secret<TrustedContact>('trusted_contact').then((x) => setC(x ?? null)); }, [store]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!name.trim()) er.name = 'Enter a name.';
    if (!/^\+?[\d\s-]{6,20}$/.test(phone.trim())) er.phone = 'Enter a phone number (digits, spaces, dashes, optional +).';
    setErr(er);
    if (Object.keys(er).length) return;
    const v = { name: name.trim(), phone: phone.trim() };
    await store!.setSecret('trusted_contact', v);
    setC(v); setName(''); setPhone(''); setMsg('Saved on this device only. It appears on the Help page.');
  };
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      <p className="muted small">One tap from the Help page to call someone you chose. Stored encrypted on this device only, never sent to the server, and the app never contacts them for you.</p>
      {c ? <p>Trusted person: <strong>{c.name}</strong> ({c.phone}) <button className="btn btn-small" onClick={async () => { await store!.setSecret('trusted_contact', null); setC(null); setMsg('Removed.'); }}>Remove</button></p> : (
        <form onSubmit={save} className="grid2" noValidate>
          <Field label="Their name" value={name} onChange={(e) => setName(e.target.value)} error={err.name} maxLength={60} />
          <Field label="Their phone number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={err.phone} />
          <button className="btn btn-primary">Save trusted person</button>
        </form>
      )}
    </>
  );
}

function Reminder() {
  const [pref, setPref] = useState<{ time: string } | null>(() => JSON.parse(localStorage.getItem('mh.reminder') ?? 'null'));
  const [time, setTime] = useState(pref?.time ?? '20:00');
  const [msg, setMsg] = useState('');
  const supported = typeof Notification !== 'undefined';
  const enable = async () => {
    if (!supported) return setMsg('This browser does not support notifications.');
    const p = await Notification.requestPermission();
    if (p !== 'granted') return setMsg('Notifications were not allowed, so no reminder is set.');
    const v = { time }; localStorage.setItem('mh.reminder', JSON.stringify(v)); setPref(v);
    setMsg(`Reminder set for ${time} while the app is open on this device.`);
  };
  return (
    <>
      {msg && <Alert kind="info" onClose={() => setMsg('')}>{msg}</Alert>}
      <p>Notifications always say only “{REMINDER_TEXT}”, never anything personal.</p>
      {pref ? <p>Daily reminder at {pref.time}. <button className="btn btn-small" onClick={() => { localStorage.removeItem('mh.reminder'); setPref(null); setMsg('Reminder turned off.'); }}>Turn off</button></p> : (
        <div className="inline-form"><Field label="Time" type="time" value={time} onChange={(e) => setTime(e.target.value)} /><button className="btn btn-small" onClick={() => void enable()}>Turn on reminder</button></div>
      )}
      <p className="muted small">Shortcut: reminders fire only while the app is open (no push server in this local demo).</p>
    </>
  );
}

function DataRequests() {
  const [list, setList] = useState<any[] | null>(null);
  const [type, setType] = useState('correction');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const load = () => api('/data-requests').then((r) => setList(r.requests)).catch((e: ApiError) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    try { await api('/data-requests', { method: 'POST', body: { type, note } }); setNote(''); setMsg('Request sent to the admin team.'); await load(); }
    catch (x) { setErr((x as ApiError).message); }
  };
  return (
    <>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {err && <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>}
      <form onSubmit={submit}>
        <Select label="Request type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="access">Access: tell me what you hold</option>
          <option value="correction">Correction of my data</option>
          <option value="deletion">Deletion help</option>
          <option value="grievance">Grievance or complaint</option>
        </Select>
        <TextArea label="Details (the admin team will read this note)" rows={3} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        <button className="btn">Send request</button>
      </form>
      {list && list.length > 0 && <ul className="list small">{list.map((r) => <li key={r.id}>{fmtDate(r.created_at)} · {r.type} · <Badge kind={r.status === 'resolved' ? 'good' : 'neutral'}>{r.status.replace('_', ' ')}</Badge>{r.resolution_note ? ` · ${r.resolution_note}` : ''}</li>)}</ul>}
    </>
  );
}

function DeleteAccount() {
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<ApiError | null>(null);
  const [done, setDone] = useState('');
  const del = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    try {
      const r = await api('/account', { method: 'DELETE', body: { password, confirm } });
      setDone(r.disclosure);
      setTimeout(() => void signOut('discard'), 2500);
    } catch (x) { setErr(x as ApiError); }
  };
  return (
    <>
      <p>Deletes your account and everything derived from it: journal, check-ins, reflections, About me, chat, sessions, remarks and share packs.</p>
      <button className="btn btn-danger" onClick={() => setOpen(true)}>Delete my account</button>
      <Modal open={open} title="Delete your account?" onClose={() => setOpen(false)}>
        {done ? <Alert kind="success">Account deleted. {done}</Alert> : (
          <form onSubmit={del} noValidate>
            <p>This cannot be undone. Export your data first if you want a copy. Share packs a professional already viewed cannot be un-seen.</p>
            <p className="muted small">Copies inside database backups made before deletion remain until those backups are rotated out.</p>
            {err && <Alert kind="error">{err.message}</Alert>}
            <Field label="Your password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={err?.fields.password} />
            <Field label='Type DELETE to confirm' value={confirm} onChange={(e) => setConfirm(e.target.value)} error={err?.fields.confirm} />
            <div className="row"><button className="btn btn-danger">Delete permanently</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}

export function SettingsPage() {
  const { me } = useSession();
  const isUser = me?.user.role === 'user';
  return (
    <Page title="Settings and your data" actions={<SignOutButton />}>
      <p className="muted">Signed in as {me?.user.display_name} ({me?.user.email}).</p>
      {isUser && <Card title="Goals"><Goals /></Card>}
      {isUser && <Card title="App lock"><p className="muted small">A PIN for this device, useful on shared phones. If you forget it, sign in again.</p><PinSettings /></Card>}
      {isUser && <Card title="Reminders"><Reminder /></Card>}
      {isUser && <Card title="Trusted person"><TrustedContactForm /></Card>}
      <Card title="Export your data">
        <p>Download everything the app holds about you.</p>
        <div className="row">
          <a className="btn" href="/api/account/export.json" download>Download JSON</a>
          <a className="btn" href="/api/account/export.pdf" download>Download PDF</a>
        </div>
      </Card>
      <Card title="Data requests and grievances"><DataRequests /></Card>
      <Card title="Delete account"><DeleteAccount /></Card>
    </Page>
  );
}
