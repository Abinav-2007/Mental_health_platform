// App lock (N06): a device-local PIN, hashed with PBKDF2 and stored in this user's on-device store.
// Forgotten PIN = sign in again. Notifications use generic text only.
import { useEffect, useState, type FormEvent } from 'react';
import { useSession } from './session';
import { Field, Alert, Modal } from './ui';
import { todayLocal } from './api';
import { HELP_LINES } from '../../shared/help';

export const REMINDER_TEXT = 'Time for your check-in';

async function derive(pin: string, salt: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 200_000 }, k, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
export async function hashPin(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: btoa(String.fromCharCode(...salt)), hash: await derive(pin, salt) };
}
export async function verifyPin(pin: string, stored: { salt: string; hash: string }) {
  return (await derive(pin, Uint8Array.from(atob(stored.salt), (c) => c.charCodeAt(0)))) === stored.hash;
}

export function AppLock({ onUnlock }: { onUnlock: () => void }) {
  const { store, signOut } = useSession();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  useEffect(() => { document.title = 'Locked · Mindful (DEMO)'; }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const stored = await store!.meta<{ salt: string; hash: string }>('pin');
    if (stored && (await verifyPin(pin, stored))) onUnlock();
    else { setErr('That PIN is not right. Try again.'); setPin(''); }
    setBusy(false);
  };
  return (
    <main id="main" className="center lock">
      <div className="demo-banner" role="note"><strong>DEMO</strong> · synthetic data · not a real service</div>
      <h1>Mindful is locked</h1>
      <form onSubmit={submit} className="card narrow">
        <Field label="Enter your PIN" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} error={err} autoFocus />
        <button className="btn btn-primary" disabled={busy || pin.length < 4}>{busy ? 'Checking…' : 'Unlock'}</button>
        <button type="button" className="link" onClick={() => setForgot(true)}>Forgot PIN?</button>
      </form>
      <section className="card narrow" aria-labelledby="lock-help"><h2 id="lock-help">Need help now?</h2>
        <ul className="help-lines">{HELP_LINES.map((l) => <li key={l.number}><a className="btn btn-help" href={l.tel}>Call {l.number}</a> <span>{l.name}</span></li>)}</ul>
      </section>
      <Modal open={forgot} title="Forgot your PIN?" onClose={() => setForgot(false)}>
        <p>Sign in again to reset the lock. Any changes not yet synced stay on this device, encrypted, for your next sign-in.</p>
        <div className="row">
          <button className="btn btn-primary" onClick={() => void signOut('keep')}>Sign out and keep unsynced changes</button>
          <button className="btn" onClick={() => setForgot(false)}>Cancel</button>
        </div>
      </Modal>
    </main>
  );
}

export function PinSettings() {
  const { store } = useSession();
  const [has, setHas] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  useEffect(() => { store?.meta('pin').then((p) => setHas(!!p)); }, [store]);
  if (!store || has === null) return null;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pin)) return setMsg({ kind: 'error', text: 'Use 4 to 8 digits.' });
    if (pin !== pin2) return setMsg({ kind: 'error', text: 'The two PINs do not match.' });
    await store.setMeta('pin', await hashPin(pin));
    setHas(true); setPin(''); setPin2('');
    setMsg({ kind: 'success', text: 'App lock is on. You will be asked for the PIN when you open the app.' });
  };
  return (
    <div>
      {msg && <Alert kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Alert>}
      {has ? (
        <p>App lock is on for this device. <button className="btn btn-small" onClick={async () => { await store.setMeta('pin', null); setHas(false); setMsg({ kind: 'success', text: 'App lock turned off.' }); }}>Turn off</button></p>
      ) : (
        <form onSubmit={save} className="grid2">
          <Field label="New PIN (4–8 digits)" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value)} />
          <Field label="Repeat PIN" type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value)} />
          <button className="btn btn-primary">Turn on app lock</button>
        </form>
      )}
    </div>
  );
}

// Daily reminder while the app is open; the notification never contains personal content.
export function useReminder() {
  const { store, me } = useSession();
  useEffect(() => {
    if (!store?.unlocked || me?.user.role !== 'user') return;
    const tick = async () => {
      const pref = JSON.parse(localStorage.getItem('mh.reminder') ?? 'null') as { time: string } | null;
      if (!pref || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const today = todayLocal();
      const now = new Date();
      const [hh, mm] = pref.time.split(':').map(Number);
      if (now.getHours() * 60 + now.getMinutes() < hh * 60 + mm) return;
      if (localStorage.getItem('mh.reminded') === today) return;
      const checkins = await store.all('checkin');
      if (checkins.some((c) => c.data.day === today)) return;
      localStorage.setItem('mh.reminded', today);
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification('Mindful', { body: REMINDER_TEXT, tag: 'checkin' });
      else new Notification('Mindful', { body: REMINDER_TEXT });
    };
    const t = window.setInterval(() => void tick(), 60_000);
    void tick();
    return () => clearInterval(t);
  }, [store, me]);
}
