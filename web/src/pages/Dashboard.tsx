import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, api, ApiError, todayLocal } from '../api';
import { useSyncState } from '../session';
import { Alert, Card, Empty, Loading, Page } from '../ui';
import { ACTIVITIES, type ActivityKey } from '../../../shared/activities';

const DIMS = ['mood', 'energy', 'stress', 'anxiety', 'motivation'] as const;
const COLORS: Record<string, string> = { mood: '#2f6f5e', energy: '#b06a00', stress: '#a3324a', anxiety: '#5a4fb0', motivation: '#1f5f99' };
const TREND: Record<string, string> = { easier: 'Easier than last week', harder: 'Harder than last week', similar: 'About the same', unknown: 'No earlier week to compare' };

function Chart({ series, today, dim }: { series: any[]; today: string; dim: string }) {
  const W = 560, H = 160, P = 28;
  const days = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
  const by = new Map(series.map((s) => [s.day, s]));
  const x = (i: number) => P + (i * (W - P * 2)) / 27;
  const y = (v: number) => H - P - ((v - 1) * (H - P * 2)) / 4;
  // Missing days break the line: they are shown as gaps, never interpolated.
  const segs: string[] = [];
  let cur = '';
  days.forEach((d, i) => {
    const p = by.get(d);
    if (!p) { if (cur) segs.push(cur); cur = ''; return; }
    cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[dim]).toFixed(1)} `;
  });
  if (cur) segs.push(cur);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${dim} over the last 28 days, 1 to 5. Gaps are days without a check-in. A table version follows.`}>
      {[1, 3, 5].map((v) => <g key={v}><line x1={P} x2={W - P} y1={y(v)} y2={y(v)} className="gridline" /><text x={4} y={y(v) + 4} className="axis">{v}</text></g>)}
      {segs.map((s, i) => <path key={i} d={s} fill="none" stroke={COLORS[dim]} strokeWidth={2.5} />)}
      {days.map((d, i) => by.get(d) ? <circle key={d} cx={x(i)} cy={y(by.get(d)[dim])} r={3} fill={COLORS[dim]} /> : <circle key={d} cx={x(i)} cy={H - P + 10} r={2} className="missing-dot" />)}
      <text x={P} y={H - 4} className="axis">{days[0].slice(5)}</text>
      <text x={W - P - 30} y={H - 4} className="axis">{today.slice(5)}</text>
    </svg>
  );
}

export function DashboardPage() {
  const st = useSyncState();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [dim, setDim] = useState<string>('mood');
  const today = todayLocal();
  const load = () => { setErr(''); api(`/dashboard?today=${today}`).then(setD).catch((e: ApiError) => setErr(e.message)); };
  useEffect(() => { if (st?.online) load(); }, [st?.online, st?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st?.online && !d) return <Page title="Dashboard"><Alert kind="warn">The dashboard needs a connection. Your check-ins are saved on this device and will be included once synced.</Alert></Page>;
  if (err) return <Page title="Dashboard"><Alert kind="error">{err} <button className="link" onClick={load}>Try again</button></Alert></Page>;
  if (!d) return <Page title="Dashboard"><Loading /></Page>;
  const r = d.report;
  return (
    <Page title="Dashboard">
      {d.quote && <blockquote className="quote"><p>{d.quote.text}</p></blockquote>}
      <Card title={`Your week (${r.from} to ${r.to})`}>
        {r.text.map((t: string, i: number) => <p key={i}>{t}</p>)}
        {r.suggestHelp && <p><Link className="btn btn-help btn-small" to="/help">Who you can talk to</Link></p>}
        {r.daysWithData > 0 && (
          <table className="table">
            <caption className="sr-only">Average for each area this week and last week</caption>
            <thead><tr><th scope="col">Area</th><th scope="col">This week</th><th scope="col">Last week</th><th scope="col">Trend</th></tr></thead>
            <tbody>{r.dimensions.map((x: any) => (
              <tr key={x.dimension}><th scope="row">{x.dimension}{x.dimension === 'stress' || x.dimension === 'anxiety' ? ' (lower is easier)' : ''}</th>
                <td>{x.average ?? '—'}</td><td>{x.previousAverage ?? '—'}</td><td>{TREND[x.trend]}</td></tr>
            ))}</tbody>
          </table>
        )}
        <p className="muted small">From your five core check-in sliders. {r.daysWithData} of 7 days checked in; {r.missingDays} missing. Missing days are never filled in.</p>
      </Card>
      <Card title="Last 28 days">
        <div className="seg" role="radiogroup" aria-label="Area to show">
          {DIMS.map((x) => <label key={x} className={dim === x ? 'on' : ''}><input type="radio" name="dim" value={x} checked={dim === x} onChange={() => setDim(x)} />{x}</label>)}
        </div>
        {d.series.length ? <Chart series={d.series} today={today} dim={dim} /> : <Empty><p>No check-ins in the last 28 days.</p></Empty>}
        <details><summary>Show as a table</summary>
          <table className="table"><thead><tr><th scope="col">Day</th>{DIMS.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
            <tbody>{d.series.map((s: any) => <tr key={s.day}><th scope="row">{s.day}</th>{DIMS.map((x) => <td key={x}>{s[x]}</td>)}</tr>)}</tbody></table>
        </details>
      </Card>
      <div className="grid">
        <Card title="What helps me">
          {!d.what_helps.activities.length ? <Empty><p>Do a few activities and check in the next day, and patterns will show here.</p></Empty> : (
            <>
              <ul>{d.what_helps.activities.map((a: any) => (
                <li key={a.activity}>{ACTIVITIES[a.activity as ActivityKey]?.title ?? a.activity}: next-day mood averaged <strong>{a.mood_next_day}</strong> after {a.times} time(s) (your overall average is {d.what_helps.overall_mood}).</li>
              ))}</ul>
              <p className="muted small">These are your own observations over the last 60 days, not proof that an activity caused a change.</p>
            </>
          )}
          {d.what_helps.before_after.length > 0 && (
            <>
              <h3>Right after an activity</h3>
              <ul>{d.what_helps.before_after.map((a: any) => (
                <li key={a.activity}>{ACTIVITIES[a.activity as ActivityKey]?.title ?? a.activity}: you rated yourself <strong>{a.avg_change > 0 ? `${a.avg_change} higher` : a.avg_change < 0 ? `${-a.avg_change} lower` : 'the same'}</strong> afterwards on average ({a.times} time(s)).</li>
              ))}</ul>
            </>
          )}
        </Card>
        <Card title="Activity days">
          <p><strong>{d.exercise_rate.last7}</strong> of the last 7 days and <strong>{d.exercise_rate.last30}</strong> of the last 30 days had at least one activity.</p>
          <p className="muted small">No streaks to break: every day you do something counts on its own.</p>
        </Card>
        <Card title="Habits this week">
          {!d.habits.length ? <p className="muted">No habits yet. Add up to three on <Link to="/">Today</Link>.</p> : (
            <ul>{d.habits.map((h: any) => <li key={h.id}>{h.name}: done on {h.days_done.length} of 7 days</li>)}</ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
