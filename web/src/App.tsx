import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { SessionProvider, useSession, useSyncState } from './session';
import { Loading } from './ui';
import { aiDisclosure } from './pages/Consent';
import { AppLock, useReminder } from './lock';
import { LoginPage, RegisterPage } from './pages/Auth';
import { HelpPage } from './pages/Help';
import { TodayPage } from './pages/Today';
import { JournalPage, JournalEditor } from './pages/Journal';
import { ActivitiesPage, BreathingPage, SoundsPage, FocusGamePage, ThoughtRecordPage } from './pages/Activities';
import { ChatPage } from './pages/Chat';
import { DashboardPage } from './pages/Dashboard';
import { AboutMePage } from './pages/AboutMe';
import { ConsentPage } from './pages/Consent';
import { SessionsPage } from './pages/Sessions';
import { EventsPage } from './pages/Events';
import { SettingsPage } from './pages/Settings';
import { ConflictsPage } from './pages/Conflicts';
import { ProPage } from './pages/Pro';
import { AdminPage } from './pages/Admin';
import { MePage } from './pages/Me';

function DemoBanner() {
  return <div className="demo-banner" role="note"><strong>DEMO</strong> · synthetic data · not a real service · not monitored</div>;
}

function AiIndicator() {
  const { me } = useSession();
  if (!me) return null;
  const ai = me.ai;
  const name = ai.mode === 'gemini' ? 'Gemini (free)' : 'local model';
  const text = ai.mode === 'off' ? 'AI: off (rules)' : `AI: ${name}${ai.available ? '' : ' unavailable'}`;
  return <span className={`pill ${ai.available ? 'pill-on' : ''}`} title={ai.reason ?? aiDisclosure(ai.mode)}>{text}</span>;
}

function SyncIndicator() {
  const s = useSyncState();
  if (!s) return null;
  const label = !s.online ? `Offline${s.pending ? ` · ${s.pending} to sync` : ''}` : s.syncing ? 'Syncing…' : s.pending ? `${s.pending} to sync` : 'Synced';
  return <span className={`pill ${s.online ? '' : 'pill-off'}`} role="status" aria-live="polite">{label}</span>;
}

const NAV: Record<string, [string, string][]> = {
  user: [['/', 'Today'], ['/journal', 'Journal'], ['/activities', 'Activities'], ['/chat', 'Chat'], ['/me', 'Me']],
  professional: [['/pro', 'Dashboard']],
  admin: [['/admin', 'Admin']],
};

function Shell() {
  const { status, me, sync, offlineBoot } = useSession();
  const st = useSyncState();
  const loc = useLocation();
  useReminder();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  if (status === 'loading') return <main id="main" className="center"><Loading label="Starting…" /></main>;

  const role = me?.user.role;
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <DemoBanner />
      <header className="top">
        <Link to={role === 'professional' ? '/pro' : role === 'admin' ? '/admin' : '/'} className="brand">Mindful</Link>
        <div className="top-right">
          {status === 'signed_in' && <AiIndicator />}
          <SyncIndicator />
          <Link to="/help" className="btn btn-help btn-small" aria-label="Help: who to contact now">Help</Link>
        </div>
      </header>
      {status === 'signed_in' && role && (
        <nav className="nav" aria-label="Main">
          {NAV[role].map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
        </nav>
      )}
      <main id="main">
        {offlineBoot && <div className="alert alert-warn" role="status">You're offline. Journal and check-ins work and will sync when you reconnect.</div>}
        {st?.conflicts.length ? (
          <div className="alert alert-warn" role="status">{st.conflicts.length} item(s) were changed on two devices. Both versions are kept. <Link to="/conflicts">Choose which to keep</Link></div>
        ) : null}
        {st?.errors.map((e, i) => <div key={i} className="alert alert-error" role="alert">{e} <button className="link" onClick={() => sync?.dismiss('errors')}>Dismiss</button></div>)}
        {st?.notices.map((e, i) => <div key={i} className="alert alert-warn" role="status">{e} <Link to="/me/sessions">Review share packs</Link> <button className="link" onClick={() => sync?.dismiss('notices')}>Dismiss</button></div>)}
        <Routes>
          <Route path="/help" element={<HelpPage />} />
          {status === 'signed_out' && <>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </>}
          {status === 'signed_in' && role === 'user' && <>
            <Route path="/" element={<TodayPage />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/journal/new" element={<JournalEditor />} />
            <Route path="/journal/:id" element={<JournalEditor />} />
            <Route path="/activities" element={<ActivitiesPage />} />
            <Route path="/activities/breathing" element={<BreathingPage />} />
            <Route path="/activities/sounds" element={<SoundsPage />} />
            <Route path="/activities/focus" element={<FocusGamePage />} />
            <Route path="/activities/thought-record" element={<ThoughtRecordPage />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/me" element={<MePage />} />
            <Route path="/me/dashboard" element={<DashboardPage />} />
            <Route path="/me/about" element={<AboutMePage />} />
            <Route path="/me/consent" element={<ConsentPage />} />
            <Route path="/me/sessions" element={<SessionsPage />} />
            <Route path="/me/settings" element={<SettingsPage />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/conflicts" element={<ConflictsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>}
          {status === 'signed_in' && role === 'professional' && <>
            <Route path="/pro" element={<ProPage />} />
            <Route path="/me/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/pro" replace />} />
          </>}
          {status === 'signed_in' && role === 'admin' && <>
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </>}
        </Routes>
      </main>
      <footer className="foot">
        <p>Mindful is an academic demo with synthetic data. It is not a medical service and nobody monitors it. In an emergency call <a href="tel:112">112</a>; for mental-health support call Tele-MANAS <a href="tel:14416">14416</a>.</p>
      </footer>
    </>
  );
}

function Locked({ children }: { children: React.ReactNode }) {
  const { me, store } = useSession();
  const [locked, setLocked] = useState<boolean | null>(null);
  useEffect(() => {
    if (!store?.unlocked || me?.user.role !== 'user') { setLocked(false); return; }
    store.meta<string>('pin').then((p) => setLocked(!!p));
  }, [store, me]);
  // Lock again after 5 minutes in the background.
  useEffect(() => {
    if (!store?.unlocked) return;
    let hiddenAt = 0;
    const onVis = async () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 5 * 60_000 && (await store.meta('pin'))) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [store]);
  if (locked === null) return null;
  return locked ? <AppLock onUnlock={() => setLocked(false)} /> : <>{children}</>;
}

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Locked><Shell /></Locked>
      </BrowserRouter>
    </SessionProvider>
  );
}
