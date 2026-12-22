import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, fmtDate, todayLocal } from '../api';
import { useLocal, useSession, useSyncState } from '../session';
import { Alert, Card, Empty, Loading, Page, Scale, Select, TextArea } from '../ui';
import { ACTIVITIES } from '../../../shared/activities';

// N09: optional one-tap mood before an activity, and after it is logged. The "after" tap updates the same log.
const useLog = () => {
  const { sync } = useSession();
  const [before, setBefore] = useState<number | null>(null);
  const [logged, setLogged] = useState<{ id: string; data: Record<string, unknown> } | null>(null);
  const [after, setAfter] = useState<number | null>(null);
  const log = async (activity: string, duration_s: number) => {
    const id = crypto.randomUUID();
    const data = { activity, day: todayLocal(), duration_s: Math.round(duration_s), exercise_id: null, before, after: null };
    await sync!.write('activity_log', id, data);
    setLogged({ id, data }); setBefore(null); setAfter(null); // a tap belongs to one log only
  };
  const taps = logged ? (
    <Scale label="And how do you feel now?" name="mood-after" value={after} low="Very low" high="Very good"
      onChange={(n) => { setAfter(n); void sync!.write('activity_log', logged.id, { ...logged.data, after: n }); }} />
  ) : (
    <Scale label="How do you feel right now?" name="mood-before" value={before} onChange={setBefore} low="Very low" high="Very good" />
  );
  const reset = () => { setLogged(null); setBefore(null); setAfter(null); };
  return Object.assign(log, { taps, reset, logged });
};
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function ActivitiesPage() {
  const links: [keyof typeof ACTIVITIES, string][] = [['breathing', '/activities/breathing'], ['sounds', '/activities/sounds'], ['focus_game', '/activities/focus'], ['thought_record', '/activities/thought-record']];
  return (
    <Page title="Activities">
      <p className="muted">Short activities to pause and reset. They are not treatments.</p>
      <ul className="tiles">
        {links.map(([k, to]) => <li key={k}><Link to={to} className="tile"><strong>{ACTIVITIES[k].title}</strong><span>{ACTIVITIES[k].blurb}</span></Link></li>)}
        <li><Link to="/" className="tile"><strong>{ACTIVITIES.exercise.title}</strong><span>{ACTIVITIES.exercise.blurb}</span></Link></li>
      </ul>
    </Page>
  );
}

const PATTERNS = { '4-6': [4, 0, 6, 0], '4-4-4-4': [4, 4, 4, 4], '4-7-8': [4, 7, 8, 0] } as const;
const PHASES = ['Breathe in', 'Hold', 'Breathe out', 'Hold'];

export function BreathingPage() {
  const log = useLog();
  const [pattern, setPattern] = useState<keyof typeof PATTERNS>('4-6');
  const [minutes, setMinutes] = useState(2);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState(0);
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState(0);
  const [vibrate, setVibrate] = useState(false);
  const [motion, setMotion] = useState(!reducedMotion());
  const [done, setDone] = useState('');
  const started = useRef(0);

  useEffect(() => {
    if (!running) return;
    const seq: readonly number[] = PATTERNS[pattern];
    let p = 0; let c: number = seq[0];
    setPhase(0); setCount(c);
    if (vibrate) navigator.vibrate?.(200);
    const t = window.setInterval(() => {
      c -= 1;
      if (c <= 0) {
        do { p = (p + 1) % 4; } while (seq[p] === 0);
        c = seq[p];
        setPhase(p);
        if (vibrate) navigator.vibrate?.(p === 0 ? 200 : p === 2 ? [100, 80, 100] : 50);
      }
      setCount(c);
      setLeft((l) => Math.max(0, l - 1));
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, pattern, vibrate]);

  useEffect(() => { if (running && left === 0) void finish(); }, [left, running]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    if (log.logged) log.reset(); // a new round; otherwise keep the "before" tap just given
    setDone(''); setLeft(minutes * 60); started.current = Date.now(); setRunning(true);
  };
  const finish = async () => {
    setRunning(false);
    const secs = (Date.now() - started.current) / 1000;
    if (secs >= 20) { await log('breathing', secs); setDone(`Nice. You breathed for ${Math.round(secs / 60 * 10) / 10} minutes. Logged to your activities.`); }
  };
  const scale = phase === 0 ? 'grow' : phase === 2 ? 'shrink' : phase === 1 ? 'full' : 'small';
  return (
    <Page title="Paced breathing">
      <p><Link to="/activities">← Activities</Link></p>
      <div className="card mood-taps">{log.taps}<p className="muted small">Optional. Your taps feed "What helps me" on the dashboard.</p></div>
      {done && <Alert kind="success" onClose={() => setDone('')}>{done}</Alert>}
      <Card>
        {!running ? (
          <div className="grid2">
            <Select label="Pattern" value={pattern} onChange={(e) => setPattern(e.target.value as keyof typeof PATTERNS)}>
              <option value="4-6">In 4, out 6 (calming)</option>
              <option value="4-4-4-4">Box: 4-4-4-4</option>
              <option value="4-7-8">4-7-8</option>
            </Select>
            <Select label="Length" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[1, 2, 3, 5].map((m) => <option key={m} value={m}>{m} minute{m > 1 ? 's' : ''}</option>)}
            </Select>
            <label className="check"><input type="checkbox" checked={motion} onChange={(e) => setMotion(e.target.checked)} /> Show moving circle</label>
            <label className="check"><input type="checkbox" checked={vibrate} onChange={(e) => setVibrate(e.target.checked)} /> Vibrate on each phase (phones)</label>
            <button className="btn btn-primary" onClick={start}>Start</button>
          </div>
        ) : (
          <div className="breath">
            {motion && <div className={`breath-circle ${scale}`} style={{ transitionDuration: `${PATTERNS[pattern][phase]}s` }} aria-hidden="true" />}
            <p className="breath-text" aria-live="assertive">{PHASES[phase]} · {count}</p>
            <p className="muted">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</p>
            <button className="btn" onClick={() => void finish()}>Stop</button>
          </div>
        )}
      </Card>
    </Page>
  );
}

// All sounds are synthesised on the device: no third-party audio files, so no licensing risk.
function makeSound(ctx: AudioContext, gen: string): AudioNode {
  if (gen === 'hum') {
    const g = ctx.createGain(); g.gain.value = 0.15;
    for (const f of [110, 165, 220]) { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(); }
    return g;
  }
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (gen === 'pink') { b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.5; }
    else if (gen === 'brown' || gen === 'waves') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else d[i] = w * 0.3;
  }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.start();
  if (gen !== 'waves') return src;
  const g = ctx.createGain(); g.gain.value = 0.5;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.1;
  const depth = ctx.createGain(); depth.gain.value = 0.45;
  lfo.connect(depth).connect(g.gain); lfo.start();
  src.connect(g);
  return g;
}

export function SoundsPage() {
  const st = useSyncState();
  const log = useLog();
  const [sounds, setSounds] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [volume, setVolume] = useState(0.5);
  const ctx = useRef<AudioContext | null>(null);
  const gain = useRef<GainNode | null>(null);
  const started = useRef(0);
  const fallback = [{ id: 'w', title: 'White noise', generator: 'white', licence: 'CC0 1.0 (generated)', licence_note: 'Synthesised in your browser.' }];
  useEffect(() => {
    if (!st?.online) { setSounds((s) => s ?? fallback); return; }
    api('/library/sounds').then((r) => setSounds(r.sounds)).catch((e: ApiError) => { setErr(e.message); setSounds(fallback); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st?.online]);
  useEffect(() => () => { void ctx.current?.close(); }, []);
  useEffect(() => { if (gain.current) gain.current.gain.value = volume; }, [volume]);

  const stop = async () => {
    const secs = (Date.now() - started.current) / 1000;
    await ctx.current?.close(); ctx.current = null; setPlaying(null);
    if (secs >= 30) await log('sounds', secs);
  };
  const play = async (s: any) => {
    if (playing) await stop();
    const c = new AudioContext();
    const g = c.createGain(); g.gain.value = volume; g.connect(c.destination);
    makeSound(c, s.generator).connect(g);
    ctx.current = c; gain.current = g; started.current = Date.now(); setPlaying(s.id);
  };
  return (
    <Page title="Sounds">
      <p><Link to="/activities">← Activities</Link></p>
      <div className="card mood-taps">{log.taps}<p className="muted small">Optional. Your taps feed "What helps me" on the dashboard.</p></div>
      {err && <Alert kind="warn">{err} Showing the built-in sound.</Alert>}
      {!sounds ? <Loading /> : (
        <Card>
          <label className="field">Volume <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" /></label>
          <ul className="list">
            {sounds.map((s) => (
              <li key={s.id} className="sound-row">
                <div><strong>{s.title}</strong><br /><span className="muted small">Licence: {s.licence}. {s.licence_note}</span></div>
                {playing === s.id ? <button className="btn" onClick={() => void stop()} aria-pressed="true">Stop {s.title}</button>
                  : <button className="btn btn-primary" onClick={() => void play(s)}>Play {s.title}</button>}
              </li>
            ))}
          </ul>
          <p className="muted small">Listening for 30 seconds or more is logged to your activities.</p>
        </Card>
      )}
    </Page>
  );
}

const SYMBOLS = ['☀', '☾', '✿', '♣', '★', '❄'];
export function FocusGamePage() {
  const log = useLog();
  const fresh = () => [...SYMBOLS, ...SYMBOLS].map((s, i) => ({ k: i, s, open: false, matched: false })).sort(() => Math.random() - 0.5);
  const [cards, setCards] = useState(fresh);
  const [sel, setSel] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [msg, setMsg] = useState('');
  const started = useRef(Date.now());
  const won = cards.every((c) => c.matched);
  useEffect(() => {
    if (won) { void log('focus_game', (Date.now() - started.current) / 1000); setMsg(`All pairs found in ${moves} moves. Logged to your activities.`); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);
  const flip = (i: number) => {
    if (sel.length === 2 || cards[i].open || cards[i].matched) return;
    const next = cards.map((c, j) => (j === i ? { ...c, open: true } : c));
    const s = [...sel, i];
    setCards(next); setSel(s);
    if (s.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = s;
      if (next[a].s === next[b].s) { setCards(next.map((c, j) => (j === a || j === b ? { ...c, matched: true } : c))); setSel([]); setMsg('Match!'); }
      else { setMsg('Not a match.'); setTimeout(() => { setCards((cs) => cs.map((c, j) => (j === a || j === b ? { ...c, open: false } : c))); setSel([]); }, 900); }
    }
  };
  return (
    <Page title="Focus break">
      <p><Link to="/activities">← Activities</Link></p>
      <div className="card mood-taps">{log.taps}<p className="muted small">Optional. Your taps feed "What helps me" on the dashboard.</p></div>
      <p className="muted">Find the matching pairs. A short pause for your mind; not a treatment.</p>
      <p role="status" aria-live="polite">{msg}</p>
      <div className="memory" role="group" aria-label="Memory cards">
        {cards.map((c, i) => (
          <button key={c.k} className={`mcard ${c.open || c.matched ? 'open' : ''}`} onClick={() => flip(i)} disabled={c.matched}
            aria-label={c.open || c.matched ? `Card ${i + 1}: ${c.s}${c.matched ? ', matched' : ''}` : `Card ${i + 1}, face down`}>
            <span aria-hidden="true">{c.open || c.matched ? c.s : '?'}</span>
          </button>
        ))}
      </div>
      <button className="btn" onClick={() => { log.reset(); setCards(fresh()); setSel([]); setMoves(0); setMsg(''); started.current = Date.now(); }}>New game</button>
    </Page>
  );
}

export function ThoughtRecordPage() {
  const { sync } = useSession();
  const log = useLog();
  const records = useLocal(async (s) => (await s.all('thought_record')).sort((a, b) => b.data.day.localeCompare(a.data.day)));
  const empty = { situation: '', thought: '', evidence_for: '', evidence_against: '', alternative: '' };
  const [f, setF] = useState(empty);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.situation.trim()) er.situation = 'Describe the situation.';
    if (!f.thought.trim()) er.thought = 'Write the thought.';
    setErrs(er);
    if (Object.keys(er).length) return;
    await sync!.write('thought_record', crypto.randomUUID(), { day: todayLocal(), ...f });
    await log('thought_record', 0);
    setF(empty); setMsg('Saved privately to this device and your account.');
  };
  return (
    <Page title="Guided discovery">
      <p><Link to="/activities">← Activities</Link></p>
      <div className="card mood-taps">{log.taps}<p className="muted small">Optional. Your taps feed "What helps me" on the dashboard.</p></div>
      <Alert kind="info">A structured worksheet to look at a thought from different angles. It is not therapy, and its wording has not yet been reviewed by a qualified professional.</Alert>
      {msg && <Alert kind="success" onClose={() => setMsg('')}>{msg}</Alert>}
      <form className="card" onSubmit={submit} noValidate>
        <TextArea label="1. Situation: what happened?" rows={2} value={f.situation} onChange={set('situation')} error={errs.situation} maxLength={2000} />
        <TextArea label="2. Thought: what went through your mind?" rows={2} value={f.thought} onChange={set('thought')} error={errs.thought} maxLength={2000} />
        <TextArea label="3. Evidence for the thought" rows={2} value={f.evidence_for} onChange={set('evidence_for')} maxLength={2000} />
        <TextArea label="4. Evidence against the thought" rows={2} value={f.evidence_against} onChange={set('evidence_against')} maxLength={2000} />
        <TextArea label="5. An alternative, balanced view" rows={2} value={f.alternative} onChange={set('alternative')} maxLength={2000} />
        <button className="btn btn-primary">Save worksheet</button>
      </form>
      <Card title="Earlier worksheets">
        {!records ? <Loading /> : !records.length ? <Empty><p>None yet.</p></Empty> : (
          <ul className="list">
            {records.map((r) => (
              <li key={r.id}><details><summary>{fmtDate(r.data.day)}: {r.data.situation.slice(0, 60)}</summary>
                <p><strong>Thought:</strong> {r.data.thought}</p>
                <p><strong>For:</strong> {r.data.evidence_for || '—'}</p>
                <p><strong>Against:</strong> {r.data.evidence_against || '—'}</p>
                <p><strong>Alternative:</strong> {r.data.alternative || '—'}</p>
                <button className="btn btn-small btn-danger" onClick={() => void sync!.remove('thought_record', r.id)}>Delete</button>
              </details></li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}
