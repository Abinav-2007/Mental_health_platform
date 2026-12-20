import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, todayLocal } from '../api';
import { useLocal, useSession, useSyncState } from '../session';
import { Alert, Card, Field, HelpCard, Loading, Page, Scale } from '../ui';
import { checkinId, habitTickId } from '../../../shared/ids';
import { checkRisk } from '../../../shared/safety';

const CORE = [
  ['mood', 'Mood', 'Very low', 'Very good'],
  ['energy', 'Energy', 'Drained', 'Energetic'],
  ['stress', 'Stress', 'None', 'Very high'],
  ['anxiety', 'Anxiety', 'None', 'Very high'],
  ['motivation', 'Motivation', 'None', 'Very high'],
] as const;

interface Q { id: string; topic: string; text: string }

export function CheckinForm({ onDone }: { onDone?: () => void }) {
  const { me, sync } = useSession();
  const st = useSyncState();
  const today = todayLocal();
  const id = checkinId(me!.user.id, today);
  const existing = useLocal((s) => s.get(id), [id]);
  const [v, setV] = useState<Record<string, number | null>>({ mood: null, energy: null, stress: null, anxiety: null, motivation: null, sleep: null, social: null });
  const [note, setNote] = useState('');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [qs, setQs] = useState<{ questions: Q[]; notice?: string } | null>(null);
  const [qErr, setQErr] = useState('');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showMore, setShowMore] = useState(false);
  const [risk, setRisk] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (existing && !loaded) {
      const d = existing.data;
      setV({ mood: d.mood, energy: d.energy, stress: d.stress, anxiety: d.anxiety, motivation: d.motivation, sleep: d.sleep, social: d.social });
      setNote(d.note ?? '');
      setAnswers(Object.fromEntries((d.personalised ?? []).map((p: { question_id: string; answer: number }) => [p.question_id, p.answer])));
      setLoaded(true);
    }
  }, [existing, loaded]);

  useEffect(() => {
    if (!showMore || qs || !st?.online) return;
    api<{ questions: Q[]; notice?: string }>(`/checkin/questions?today=${today}&hour=${new Date().getHours()}`)
      .then(setQs).catch((e: ApiError) => setQErr(e.message));
  }, [showMore, qs, st?.online, today]);

  const suppress = async (q: Q) => {
    await api(`/checkin/questions/${q.id}/suppress`, { method: 'POST' });
    setQs((x) => x && { ...x, questions: x.questions.filter((y) => y.id !== q.id) });
    setAnswers(({ [q.id]: _, ...rest }) => rest);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing = Object.fromEntries(CORE.filter(([k]) => v[k] === null).map(([k, l]) => [k, `Choose a number for ${l.toLowerCase()}`]));
    setErrors(missing);
    if (Object.keys(missing).length) { setMsg({ kind: 'error', text: 'Please answer the five core questions. Everything else is optional.' }); return; }
    await sync!.write('checkin', id, {
      day: today, mood: v.mood, energy: v.energy, stress: v.stress, anxiety: v.anxiety, motivation: v.motivation,
      sleep: v.sleep, social: v.social, note: note.trim(),
      personalised: Object.entries(answers).map(([question_id, answer]) => ({ question_id, answer })).slice(0, 5),
    });
    setRisk(checkRisk(note).risk);
    setMsg({ kind: 'success', text: st?.online ? 'Check-in saved.' : 'Check-in saved on this device. It will sync when you are back online.' });
    onDone?.();
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Daily check-in">
      {risk && <HelpCard />}
      {msg && <Alert kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Alert>}
      {existing && <p className="muted">You already checked in today. You can update it.</p>}
      {CORE.map(([k, l, lo, hi]) => (
        <div key={k}>
          <Scale label={l} name={k} value={v[k]} onChange={(n) => setV({ ...v, [k]: n })} low={lo} high={hi} required />
          {errors[k] && <p className="field-error">{errors[k]}</p>}
        </div>
      ))}
      <button type="button" className="link" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>{showMore ? 'Hide optional questions' : 'Add more (optional)'}</button>
      {showMore && (
        <div className="optional">
          <Scale label="Sleep quality" name="sleep" value={v.sleep} onChange={(n) => setV({ ...v, sleep: n })} low="Poor" high="Great" />
          <Scale label="Social contact" name="social" value={v.social} onChange={(n) => setV({ ...v, social: n })} low="None" high="Plenty" />
          <Field label="One line about today (optional)" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} />
          <h3>Questions for you</h3>
          {!st?.online ? <p className="muted">Personalised questions need a connection. The core check-in works offline.</p>
            : qErr ? <Alert kind="error">{qErr}</Alert>
            : !qs ? <Loading label="Loading questions…" />
            : !qs.questions.length ? <p className="muted">No personalised questions today. Set goals in Settings to get some.</p>
            : <>
              {qs.notice && <Alert kind="warn">{qs.notice}</Alert>}
              {qs.questions.map((q) => (
                <div key={q.id} className="pq">
                  <Scale label={q.text} name={`q-${q.id}`} value={answers[q.id] ?? null} onChange={(n) => setAnswers({ ...answers, [q.id]: n })} low="Not at all" high="Very" />
                  <button type="button" className="link small" onClick={() => void suppress(q)}>Don't ask me this again</button>
                </div>
              ))}
            </>}
        </div>
      )}
      <div className="row"><button className="btn btn-primary">{existing ? 'Update check-in' : 'Save check-in'}</button></div>
      <p className="muted small">Skipping a day is fine. Missing days stay missing; nothing is filled in for you.</p>
    </form>
  );
}

export function HabitWidget() {
  const { me, sync } = useSession();
  const today = todayLocal();
  const habits = useLocal(async (s) => (await s.all('habit')).filter((h) => !h.data.archived));
  const ticks = useLocal(async (s) => (await s.all('habit_tick')).filter((t) => t.data.day === today && t.data.done));
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  if (!habits) return <Loading />;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Name the habit.');
    if (habits.length >= 3) return setErr('You can track up to three habits.');
    await sync!.write('habit', crypto.randomUUID(), { name: name.trim(), archived: false });
    setName(''); setErr('');
  };
  return (
    <div>
      {!habits.length && <p className="muted">No habits yet. Add up to three small things you'd like to do most days.</p>}
      <ul className="habits">
        {habits.map((h) => {
          const done = optimistic[h.id] ?? !!ticks?.some((t) => t.data.habit_id === h.id);
          return (
            <li key={h.id}>
              <label className="check">
                <input type="checkbox" checked={done} onChange={() => { setOptimistic({ ...optimistic, [h.id]: !done }); void sync!.write('habit_tick', habitTickId(me!.user.id, h.id, today), { habit_id: h.id, day: today, done: !done }); }} />
                {h.data.name}
              </label>
              <button className="link small" onClick={() => void sync!.write('habit', h.id, { ...h.data, archived: true })} aria-label={`Archive habit ${h.data.name}`}>Archive</button>
            </li>
          );
        })}
      </ul>
      {habits.length < 3 && (
        <form onSubmit={add} className="inline-form">
          <Field label="New habit" value={name} onChange={(e) => setName(e.target.value)} error={err} maxLength={60} />
          <button className="btn btn-small">Add habit</button>
        </form>
      )}
    </div>
  );
}

export function DailyExercise() {
  const { sync, me } = useSession();
  const habits = useLocal(async (s) => (await s.all('habit')).filter((h) => !h.data.archived));
  const [tick, setTick] = useState('');
  const st = useSyncState();
  const today = todayLocal();
  const [ex, setEx] = useState<any>(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [reload, setReload] = useState(0);
  const loggedToday = useLocal(async (s) => (await s.all('activity_log')).some((l) => l.data.day === today && l.data.activity === 'exercise'));
  useEffect(() => {
    if (!st?.online) return;
    setErr('');
    api(`/exercise/today?today=${today}&hour=${new Date().getHours()}`).then(setEx).catch((e: ApiError) => setErr(e.message));
  }, [st?.online, today, reload]);
  if (!st?.online && !ex) return <p className="muted">Today's exercise loads when you're online. Activities and your journal work offline.</p>;
  if (err) return <Alert kind="error">{err} <button className="link" onClick={() => setReload(reload + 1)}>Try again</button></Alert>;
  if (!ex) return <Loading />;
  if (!ex.exercise) return <p className="muted">No exercises in the library yet.</p>;
  const complete = async () => {
    await sync!.write('activity_log', crypto.randomUUID(), { activity: 'exercise', day: today, duration_s: 0, exercise_id: ex.exercise.id });
    if (tick) await sync!.write('habit_tick', habitTickId(me!.user.id, tick, today), { habit_id: tick, day: today, done: true });
    setDone(true);
  };
  return (
    <div>
      {ex.notice && <Alert kind="warn">{ex.notice}</Alert>}
      <h3>{ex.exercise.title}</h3>
      <p>{ex.exercise.text}</p>
      {ex.source === 'ai' && <p className="muted small">Wording tailored by AI (Gemini, free tier).</p>}
      {done || loggedToday || ex.done_today ? <p className="badge badge-good">Done today</p> : (
        <div className="inline-form">
          {!!habits?.length && (
            <div className="field"><label htmlFor="ex-habit">Also tick a habit (optional)</label>
              <select id="ex-habit" value={tick} onChange={(e) => setTick(e.target.value)}>
                <option value="">No habit</option>
                {habits.map((h) => <option key={h.id} value={h.id}>{h.data.name}</option>)}
              </select>
            </div>
          )}
          <button className="btn" onClick={() => void complete()}>Mark as done</button>
        </div>
      )}
    </div>
  );
}

function TodayExtras() {
  const st = useSyncState();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!st?.online) return;
    api(`/dashboard?today=${todayLocal()}`).then(setD).catch((e: ApiError) => setErr(e.message));
  }, [st?.online, st?.version]);
  if (!st?.online && !d) return null;
  if (err) return <Alert kind="error">{err}</Alert>;
  if (!d) return null;
  return (
    <>
      {d.sustained_low && (
        <div className="card gentle" role="status">
          <h2 className="card-title">The last few days have looked hard</h2>
          <p>You've checked in with the lowest mood for several days in a row. That sounds heavy. Talking to someone can help. Nobody has been alerted; this message is only for you.</p>
          <Link className="btn btn-help" to="/help">See who you can contact</Link>
        </div>
      )}
      {d.quote && <blockquote className="quote"><p>{d.quote.text}</p><footer className="muted small">{d.quote.source}</footer></blockquote>}
    </>
  );
}

export function TodayPage() {
  const { me } = useSession();
  return (
    <Page title={`Today`}>
      <p className="lead">Hello, {me!.user.display_name}.</p>
      <TodayExtras />
      <div className="grid">
        <Card title="Daily check-in"><CheckinForm /></Card>
        <div>
          <Card title="Today's exercise"><DailyExercise /></Card>
          <Card title="Habits"><HabitWidget /></Card>
          <Card title="Need a pause?">
            <p><Link to="/activities/breathing">Paced breathing</Link> · <Link to="/journal/new">Write in your journal</Link> · <Link to="/help">Help</Link></p>
          </Card>
        </div>
      </div>
    </Page>
  );
}
