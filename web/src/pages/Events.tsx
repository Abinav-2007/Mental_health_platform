import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, fmtDate, fmtDateTime } from '../api';
import { Alert, Badge, Card, Empty, Loading, Page, Select } from '../ui';
import { CITIES, RADIUS_KM, distanceKm, roundCoord } from '../../../shared/geo';
import { HELP_LINES } from '../../../shared/help';

const CATS: Record<string, string> = { cultural: 'Cultural', religious: 'Religious', anti_narcotics: 'Anti-narcotics awareness', mental_health: 'Mental-health initiatives', community: 'Community', wellness: 'Wellness' };
type Loc = { name: string; lat: number; lng: number };

// Location, saved events and the last list stay in this browser only (F05, R02). The server never sees them.
export function EventsPage() {
  const [events, setEvents] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [loc, setLoc] = useState<Loc | null>(() => JSON.parse(localStorage.getItem('mh.events.loc') ?? 'null'));
  const [cat, setCat] = useState('');
  const [saved, setSaved] = useState<string[]>(() => JSON.parse(localStorage.getItem('mh.events.saved') ?? '[]'));
  const [geoMsg, setGeoMsg] = useState('');
  useEffect(() => {
    api('/public/events').then((r) => { setEvents(r.events); localStorage.setItem('mh.events.cache', JSON.stringify(r.events)); })
      .catch((e: ApiError) => {
        const cached = localStorage.getItem('mh.events.cache');
        setErr(cached ? `${e.message} Showing the last list you loaded.` : e.message);
        setEvents(cached ? JSON.parse(cached) : []);
      });
  }, []);
  const choose = (l: Loc | null) => { setLoc(l); if (l) localStorage.setItem('mh.events.loc', JSON.stringify(l)); else localStorage.removeItem('mh.events.loc'); };
  const useGps = () => {
    setGeoMsg('');
    if (!navigator.geolocation) return setGeoMsg('Location is not available in this browser. Choose a city instead.');
    navigator.geolocation.getCurrentPosition(
      (p) => choose({ name: 'Near you (rounded)', lat: roundCoord(p.coords.latitude), lng: roundCoord(p.coords.longitude) }),
      () => setGeoMsg('Location permission was not given. Choose a city instead.'),
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };
  const shown = useMemo(() => {
    if (!events || !loc) return [];
    const now = Date.now();
    return events
      .filter((e) => new Date(e.expires_at).getTime() > now) // stale listings never render, even from cache
      .filter((e) => !cat || e.category === cat)
      .map((e) => ({ ...e, km: distanceKm(loc, e) }))
      .filter((e) => e.km <= RADIUS_KM)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }, [events, loc, cat]);
  const toggleSave = (id: string) => {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id];
    setSaved(next); localStorage.setItem('mh.events.saved', JSON.stringify(next));
  };
  return (
    <Page title="Events near you">
      <p className="muted">Curated by the admin team, with a source link and the date each listing was last checked. Your location never leaves this device, and nothing about which events you save or attend is recorded on the server.</p>
      {err && <Alert kind="warn">{err}</Alert>}
      <Card>
        <div className="grid2">
          <Select label="City" value={loc && CITIES.some((c) => c.name === loc.name) ? loc.name : ''} onChange={(e) => choose(CITIES.find((c) => c.name === e.target.value) ?? null)}>
            <option value="">Choose a city…</option>
            {CITIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </Select>
          <Select label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All categories</option>
            {Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        <button className="btn btn-small" onClick={useGps}>Use my location instead (optional)</button>
        {geoMsg && <p className="field-error">{geoMsg}</p>}
        {loc && <p className="muted small">Showing events within {RADIUS_KM} km of {loc.name}.</p>}
      </Card>
      {!events ? <Loading /> : !loc ? <Empty><p>Choose a city to see events.</p></Empty> : !shown.length ? (
        <Card title="Nothing nearby right now">
          <p>There are no current listings within {RADIUS_KM} km{cat ? ' in this category' : ''}. These national and online resources are always available:</p>
          <ul>
            {HELP_LINES.slice(0, 2).map((l) => <li key={l.number}>{l.name}: <a href={l.tel}>{l.number}</a> ({l.note})</li>)}
            <li>Tele-MANAS also offers video consultations through the helpline.</li>
            <li>Try the activities in this app: breathing, sounds and guided discovery work offline.</li>
          </ul>
        </Card>
      ) : (
        <ul className="list">{shown.map((e) => (
          <li key={e.id} className="card">
            <h2 className="card-title">{e.title}</h2>
            <p>{fmtDateTime(e.starts_at)} · {e.venue} · about {Math.round(e.km)} km away</p>
            <p>{e.description}</p>
            <p className="small"><Badge>{CATS[e.category]}</Badge> Verified {fmtDate(e.last_verified)} · Listing ends {fmtDate(e.expires_at)} · <a href={e.source_url} target="_blank" rel="noopener noreferrer">Source</a></p>
            <button className="btn btn-small" aria-pressed={saved.includes(e.id)} onClick={() => toggleSave(e.id)}>{saved.includes(e.id) ? 'Saved on this device' : 'Save on this device'}</button>
            {e.sensitive && <p className="muted small">Sensitive category: no attendance or RSVP is recorded anywhere.</p>}
          </li>
        ))}</ul>
      )}
    </Page>
  );
}
