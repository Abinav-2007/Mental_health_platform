import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate, fmtDateTime } from '../api';
import { useLocal, useSession, useSyncState } from '../session';
import { Alert, Badge, Card, Empty, Field, HelpCard, Loading, Modal, Page, TextArea } from '../ui';
import { checkRisk } from '../../../shared/safety';
import { aiDestination } from './Consent';
import { ACTIVITIES, type ActivityKey } from '../../../shared/activities';

const ACT_LINKS: Record<ActivityKey, string> = { breathing: '/activities/breathing', sounds: '/activities/sounds', focus_game: '/activities/focus', thought_record: '/activities/thought-record', exercise: '/' };

export function JournalPage() {
  const entries = useLocal(async (s) => (await s.all('journal')).sort((a, b) => b.data.written_at.localeCompare(a.data.written_at)));
  const [q, setQ] = useState('');
  const shown = entries?.filter((e) => !q || `${e.data.title} ${e.data.body}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Journal" actions={<Link className="btn btn-primary" to="/journal/new">New entry</Link>}>
      <p className="muted">Private by default. Entries are saved on this device first and synced when you're online.</p>
      {!entries ? <Loading /> : !entries.length ? (
        <Empty><p>No entries yet.</p><Link className="btn btn-primary" to="/journal/new">Write your first entry</Link></Empty>
      ) : (
        <>
          <Field label="Search your entries" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          {!shown!.length && <Empty><p>No entries match “{q}”.</p></Empty>}
          <ul className="list">
            {shown!.slice(0, 100).map((e) => (
              <li key={e.id}>
                <Link to={`/journal/${e.id}`} className="list-item">
                  <strong>{e.data.title || 'Untitled'}</strong>
                  <span className="muted small">{fmtDate(e.data.written_at)}</span>
                  {e.pending && <Badge kind="warn">Not synced yet</Badge>}
                  <span className="excerpt">{e.data.body.slice(0, 140)}{e.data.body.length > 140 ? '…' : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
          {shown!.length > 100 && <p className="muted">Showing the latest 100. Use search to find older entries.</p>}
        </>
      )}
    </Page>
  );
}

export function JournalEditor() {
  const { id } = useParams();
  const isNew = !id;
  const { sync, me } = useSession();
  const st = useSyncState();
  const nav = useNavigate();
  const rec = useLocal((s) => (id ? s.get(id) : Promise.resolve(undefined)), [id]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const [risk, setRisk] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [del, setDel] = useState<null | { packs: { id: string; pro_name: string; viewed: boolean }[] }>(null);
  const [newId] = useState(() => crypto.randomUUID());
  const entryId = id ?? newId;

  useEffect(() => {
    if (rec && !dirty) { setTitle(rec.data.title ?? ''); setBody(rec.data.body); }
  }, [rec, dirty]);

  if (!isNew && rec === undefined) return <Page title="Journal entry"><Loading /></Page>;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) { setErr('Write something first.'); return; }
    setErr('');
    await sync!.write('journal', entryId, { title: title.trim(), body: body.trim(), written_at: rec?.data.written_at ?? new Date().toISOString() });
    setDirty(false);
    setRisk(checkRisk(`${title} ${body}`).risk);
    setSaved(st?.online ? 'Saved.' : 'Saved on this device. It will sync when you are back online.');
    if (isNew) nav(`/journal/${entryId}`, { replace: true });
  };

  const askDelete = async () => {
    let packs: { id: string; pro_name: string; viewed: boolean }[] = [];
    if (st?.online && rec && rec.rev > 0) packs = (await api(`/records/${entryId}/shares`).catch(() => ({ packs: [] }))).packs;
    setDel({ packs });
  };
  const doDelete = async (revoke: boolean) => {
    if (revoke) for (const p of del!.packs) await api(`/share-packs/${p.id}/revoke`, { method: 'POST' }).catch(() => {});
    await sync!.remove('journal', entryId);
    nav('/journal');
  };

  return (
    <Page title={isNew ? 'New journal entry' : 'Journal entry'}>
      <p><Link to="/journal">← All entries</Link></p>
      {risk && <HelpCard />}
      {saved && <Alert kind="success" onClose={() => setSaved('')}>{saved}</Alert>}
      <form onSubmit={save} className="card" noValidate>
        <Field label="Title (optional)" value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
        <TextArea label="What's on your mind?" rows={10} value={body} maxLength={20000} error={err} onChange={(e) => { setBody(e.target.value); setDirty(true); }} />
        <div className="row">
          <button className="btn btn-primary">Save</button>
          {!isNew && <button type="button" className="btn btn-danger" onClick={() => void askDelete()}>Delete</button>}
          {rec?.pending && <Badge kind="warn">Not synced yet</Badge>}
        </div>
      </form>
      {!isNew && rec && <ReflectPanel entryId={entryId} synced={!rec.pending && rec.rev > 0} aiConsent={!!me?.consents.P1_journal_ai} />}
      <Modal open={!!del} title="Delete this entry?" onClose={() => setDel(null)}>
        <p>Deleting removes the entry and everything built from it: its reflection and any About me items that came only from it.</p>
        {del?.packs.length ? (
          <Alert kind="warn">This entry is in {del.packs.length} active share pack(s) with {del.packs.map((p) => p.pro_name).join(', ')}.
            {del.packs.some((p) => p.viewed) ? ' It has already been viewed and cannot be un-seen.' : ''} You can also revoke the pack so it is hidden from now on.</Alert>
        ) : null}
        <p className="muted small">Copies inside database backups remain until those backups are rotated out.</p>
        <div className="row">
          {del?.packs.length ? <button className="btn btn-danger" onClick={() => void doDelete(true)}>Delete and revoke pack</button> : null}
          <button className="btn btn-danger" onClick={() => void doDelete(false)}>{del?.packs.length ? 'Delete only' : 'Delete'}</button>
          <button className="btn" onClick={() => setDel(null)}>Cancel</button>
        </div>
      </Modal>
    </Page>
  );
}

function ReflectPanel({ entryId, synced, aiConsent }: { entryId: string; synced: boolean; aiConsent: boolean }) {
  const st = useSyncState();
  const { me } = useSession();
  const [refl, setRefl] = useState<any>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [help, setHelp] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [corr, setCorr] = useState('');
  const load = () => api('/reflections').then((r) => setRefl(r.reflections.find((x: any) => x.record_id === entryId) ?? null)).catch(() => setRefl(null));
  useEffect(() => { if (st?.online && synced) void load(); }, [st?.online, synced, entryId]);

  const reflect = async () => {
    setBusy(true); setErr(''); setNotice('');
    try {
      const r = await api(`/journal/${entryId}/reflect`, { method: 'POST' });
      if (r.risk) setHelp(r.help);
      else { setRefl(r.reflection); if (r.notice) setNotice(r.notice); }
    } catch (e) { setErr((e as ApiError).message); } finally { setBusy(false); }
  };
  const mark = async (emotion_status: string, corrected_emotion?: string) => {
    try {
      await api(`/reflections/${refl.id}`, { method: 'PATCH', body: { emotion_status, corrected_emotion } });
      setCorrecting(false); await load();
    } catch (e) { setErr((e as ApiError).message); }
  };

  return (
    <Card title="Reflect on this">
      {help && <HelpCard text={help} />}
      {!st?.online ? <p className="muted">Reflection needs a connection. Your entry is safe on this device.</p>
        : !synced ? <p className="muted">Available once this entry has synced.</p>
        : refl === undefined ? <Loading /> : (
          <>
            <p className="muted small">
              {me?.ai.mode !== 'off' && aiConsent ? `When you press the button, this one entry is sent to ${aiDestination(me?.ai.mode)}.`
                : 'Reflection uses fixed rules on our server; nothing is sent to an AI service. Turn on "Journal reflection with AI" in Consent to use AI.'}
            </p>
            {err && <Alert kind="error">{err}</Alert>}
            {notice && <Alert kind="warn">{notice}</Alert>}
            {refl && (
              <div className="reflection">
                <h3>Gathering your thoughts</h3>
                <p>{refl.summary}</p>
                <h3>Possible underlying emotion</h3>
                {refl.possible_emotion || refl.corrected_emotion ? (
                  <p>
                    {refl.emotion_status === 'corrected' ? <>You said: <strong>{refl.corrected_emotion}</strong></>
                      : <><em>Possibly</em> <strong>{refl.possible_emotion}</strong></>}{' '}
                    <Badge kind={refl.emotion_status === 'possible' ? 'neutral' : refl.emotion_status === 'dismissed' ? 'warn' : 'good'}>{refl.emotion_status}</Badge>
                  </p>
                ) : <p className="muted">No clear emotion stood out.</p>}
                {refl.emotion_status === 'possible' && refl.possible_emotion && !correcting && (
                  <div className="row">
                    <button className="btn btn-small" onClick={() => void mark('confirmed')}>That's right</button>
                    <button className="btn btn-small" onClick={() => setCorrecting(true)}>Correct it</button>
                    <button className="btn btn-small" onClick={() => void mark('dismissed')}>Dismiss</button>
                  </div>
                )}
                {correcting && (
                  <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void mark('corrected', corr); }}>
                    <Field label="How did you actually feel?" value={corr} onChange={(e) => setCorr(e.target.value)} maxLength={40} />
                    <button className="btn btn-small btn-primary" disabled={!corr.trim()}>Save</button>
                    <button type="button" className="btn btn-small" onClick={() => setCorrecting(false)}>Cancel</button>
                  </form>
                )}
                <h3>Possible ways to help</h3>
                <ul>{refl.suggestions.map((s: ActivityKey) => <li key={s}><Link to={ACT_LINKS[s]}>{ACTIVITIES[s].title}</Link>: {ACTIVITIES[s].blurb}</li>)}</ul>
                <p className="muted small">Made {fmtDateTime(refl.created_at)} by {refl.mode === 'rules' ? 'fixed rules' : refl.mode === 'local' ? 'AI (local model)' : 'AI (Gemini)'}. These are possibilities, not facts. Corrections update <Link to="/me/about">About me</Link>.</p>
              </div>
            )}
            <button className="btn" disabled={busy} onClick={() => void reflect()}>{busy ? 'Reflecting…' : refl ? 'Reflect again' : 'Reflect on this'}</button>
          </>
        )}
    </Card>
  );
}
