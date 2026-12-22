import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useSession, useSyncState } from '../session';
import { Alert, HelpCard, Loading, Modal, Page } from '../ui';
import { checkRisk } from '../../../shared/safety';
import { aiDestination } from './Consent';

interface Msg { id: string; role: 'user' | 'assistant' | 'help'; text: string; mode: string }

export function ChatPage() {
  const { me } = useSession();
  const st = useSyncState();
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [localHelp, setLocalHelp] = useState(false);
  const [clear, setClear] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = () => api('/chat').then((r) => setMsgs(r.messages)).catch((e: ApiError) => { setErr(e.message); setMsgs([]); });
  useEffect(() => { if (st?.online) void load(); else setMsgs((m) => m ?? []); }, [st?.online]);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [msgs]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setErr(''); setNotice('');
    // Deterministic safety check runs on the device first, so it works offline and without AI.
    if (checkRisk(t).risk) setLocalHelp(true);
    if (!st?.online) {
      setErr(checkRisk(t).risk ? '' : "You're offline, so chat can't reply right now. Activities and your journal still work.");
      return;
    }
    setBusy(true);
    setMsgs((m) => [...(m ?? []), { id: `tmp-${Date.now()}`, role: 'user', text: t, mode: 'user' }]);
    setText('');
    try {
      const r = await api('/chat', { method: 'POST', body: { text: t } });
      if (r.notice) setNotice(r.notice);
      await load();
    } catch (x) {
      setErr(`${(x as ApiError).message} Your message was not answered.`);
      setText(t);
      await load().catch(() => {});
    } finally { setBusy(false); }
  };

  const aiOn = me?.ai.mode !== 'off' && me?.consents.P3_chat_ai;
  return (
    <Page title="Chat" actions={msgs?.length ? <button className="btn btn-small" disabled={busy} onClick={() => setClear(true)}>Clear history</button> : undefined}>
      <p className="ai-label"><strong>AI, not a person. Not monitored.</strong> {aiOn ? (me!.ai.available ? `Replies come from ${aiDestination(me!.ai.mode)}.` : `AI is unavailable: ${me!.ai.reason}`) : 'Replies use fixed rules (AI is off for chat).'} It can help you reflect, explain the app or suggest an activity. It can't diagnose, advise on medication or respond in a crisis.</p>
      {localHelp && <HelpCard />}
      {err && <Alert kind="error" onClose={() => setErr('')}>{err} <Link to="/activities">Activities</Link> · <Link to="/help">Help</Link></Alert>}
      {notice && <Alert kind="warn" onClose={() => setNotice('')}>{notice}</Alert>}
      <div className="chat" aria-live="polite" aria-label="Conversation">
        {!msgs ? <Loading /> : !msgs.length ? <p className="muted">Say hello, or tell me what's on your mind.</p> : msgs.map((m) => (
          m.role === 'help' ? <HelpCard key={m.id} text={m.text} /> :
          <div key={m.id} className={`bubble ${m.role}`}><span className="sr-only">{m.role === 'user' ? 'You said:' : 'Companion said:'}</span>{m.text}
            {m.role === 'assistant' && <span className="muted small"> · {m.mode === 'rules' ? 'rules' : 'AI'}</span>}</div>
        ))}
        {busy && <Loading label="Writing a reply…" />}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="chat-form">
        <label htmlFor="chat-input" className="sr-only">Message</label>
        <textarea id="chat-input" rows={2} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder="Type a message"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>Send</button>
      </form>
      <Modal open={clear} title="Clear chat history?" onClose={() => setClear(false)}>
        <p>This deletes all chat messages from your account.</p>
        <div className="row">
          <button className="btn btn-danger" onClick={async () => { await api('/chat', { method: 'DELETE' }); setClear(false); await load(); }}>Clear</button>
          <button className="btn" onClick={() => setClear(false)}>Cancel</button>
        </div>
      </Modal>
    </Page>
  );
}
