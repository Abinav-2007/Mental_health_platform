import { useEffect, useState } from 'react';
import { api, ApiError, fmtDateTime } from '../api';
import { useSession, useSyncState } from '../session';
import { Alert, Card, Loading, Modal, Page } from '../ui';
import { CONSENT_PURPOSES, PURPOSE_LABELS, type Purpose } from '../../../shared/schemas';

const GEMINI_DISCLOSURE = "AI replies are sent to Google's free Gemini service, which may use them to improve its products, including human review. Don't enter real personal information.";
const LOCAL_DISCLOSURE = 'AI replies are written by a small model running on this laptop (Ollama). Nothing is sent to the internet. Small models make mistakes; the fixed safety rules still run first.';
export const aiDisclosure = (mode?: string) => (mode === 'local' ? LOCAL_DISCLOSURE : GEMINI_DISCLOSURE);
// Where the text goes when AI is used, for one-line notices on Chat and Journal.
export const aiDestination = (mode?: string) => (mode === 'local' ? 'a model running on this laptop' : "Google's free Gemini service");

export function ConsentPage() {
  const { refresh, me } = useSession();
  const st = useSyncState();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [pending, setPending] = useState<Purpose | null>(null);
  const load = () => api('/consents').then(setD).catch((e: ApiError) => setErr(e.message));
  useEffect(() => { if (st?.online) void load(); }, [st?.online]);
  const set = async (purpose: string, granted: boolean) => {
    setErr('');
    setD((x: any) => x && { ...x, current: { ...x.current, [purpose]: granted } }); // optimistic; reloaded below
    try {
      await api('/consents', { method: 'POST', body: { purpose, granted } });
      await load(); await refresh();
      setMsg(`${PURPOSE_LABELS[purpose as Purpose]?.title ?? 'AI disclosure'} ${granted ? 'turned on' : 'turned off'}. This applies immediately, including to anything already in progress.`);
    } catch (e) { setErr((e as ApiError).message); await load(); }
  };
  const toggle = (p: Purpose, on: boolean) => {
    const isAi = p !== 'P4_sharing';
    if (on && isAi && !d.current.AI_DISCLOSURE) { setPending(p); return; }
    void set(p, on);
  };
  if (!st?.online && !d) return <Page title="Consent centre"><Alert kind="warn">The consent centre needs a connection so changes apply everywhere at once.</Alert></Page>;
  return (
    <Page title="Consent centre">
      <p className="muted">Private by default: nothing is sent to AI or shared unless you turn it on here. Changes apply at once, on every device, and are checked again right before anything runs.</p>
      {err && <Alert kind="error" onClose={() => setErr('')}>{err}</Alert>}
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {!d ? <Loading /> : (
        <>
          <Card title="AI service">
            <p>Current AI mode: <strong>{d.ai.mode === 'off' ? 'off (fixed rules)' : d.ai.mode === 'gemini' ? `Gemini free tier${d.ai.available ? '' : ' (unavailable)'}` : `local model${d.ai.available ? '' : ' (unavailable)'}`}</strong>. {d.ai.reason}</p>
            <p className="muted small">{aiDisclosure(d.ai.mode)}</p>
            <button className="btn" onClick={async () => { await api('/consents/ai-off', { method: 'POST' }); await load(); await refresh(); setMsg('All AI purposes are off. Every feature keeps working with fixed rules.'); }}>Turn all AI off</button>
          </Card>
          <Card title="Purposes">
            <ul className="list">
              {CONSENT_PURPOSES.map((p) => (
                <li key={p} className="consent-row">
                  <div><strong id={`l-${p}`}>{PURPOSE_LABELS[p].title}</strong><p className="muted small" id={`d-${p}`}>{PURPOSE_LABELS[p].detail}</p></div>
                  <label className="switch">
                    <input type="checkbox" role="switch" aria-labelledby={`l-${p}`} aria-describedby={`d-${p}`} checked={!!d.current[p]} onChange={(e) => toggle(p, e.target.checked)} />
                    <span>{d.current[p] ? 'On' : 'Off'}</span>
                  </label>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Never">
            <p>Your data is never used to train models, never sold, and inferred sensitive interests are never used to pick events.</p>
          </Card>
          <Card title="History (append-only)">
            <p className="muted small">Ledger version {d.version}. Each record you create remembers the version it was made under.</p>
            <ul className="list small">{d.ledger.map((l: any, i: number) => <li key={i}>{fmtDateTime(l.created_at)}: {PURPOSE_LABELS[l.purpose as Purpose]?.title ?? 'AI disclosure'} {l.granted ? 'on' : 'off'}</li>)}</ul>
          </Card>
        </>
      )}
      <Modal open={!!pending} title="Before you use AI" onClose={() => setPending(null)}>
        <p>{aiDisclosure(me?.ai.mode)}</p>
        <p>The app labels AI output as AI. It is not a person, not a therapist, and nobody monitors it.{me?.ai.mode === 'off' ? ' AI is currently switched off for this demo, so features will keep using fixed rules until it is configured.' : ''}</p>
        <div className="row">
          <button className="btn btn-primary" onClick={async () => { const p = pending!; setPending(null); await set('AI_DISCLOSURE', true); await set(p, true); }}>I understand, turn it on</button>
          <button className="btn" onClick={() => setPending(null)}>Cancel</button>
        </div>
      </Modal>
    </Page>
  );
}
