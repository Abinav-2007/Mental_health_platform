import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useSession } from '../session';
import { Alert, Field, Page, Select, TextArea } from '../ui';

export function LoginPage() {
  const { signedIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api('/auth/login', { method: 'POST', body: { email, password } });
      await signedIn();
    } catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  };
  return (
    <Page title="Sign in">
      <form onSubmit={submit} className="card narrow" noValidate>
        {err && <Alert kind="error">{err.message}</Alert>}
        <Field label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={err?.fields.email} required />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={err?.fields.password} required />
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p>New here? <Link to="/register">Create a demo account</Link></p>
      </form>
      <details className="card narrow">
        <summary>Demo accounts (synthetic)</summary>
        <ul>
          <li>User: asha@demo.local / DemoUser#2026</li>
          <li>Professional: dr.meera@demo.local / DemoPro#2026</li>
          <li>Admin: admin@demo.local / DemoAdmin#2026</li>
        </ul>
      </details>
    </Page>
  );
}

export function RegisterPage() {
  const { signedIn } = useSession();
  const [f, setF] = useState({ email: '', password: '', display_name: '', adult: false, role: 'user', role_type: 'counsellor', registration_no: '', bio: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api('/auth/register', {
        method: 'POST',
        body: { email: f.email, password: f.password, display_name: f.display_name, adult: f.adult, role: f.role,
          pro: f.role === 'professional' ? { role_type: f.role_type, registration_no: f.registration_no, bio: f.bio } : undefined },
      });
      await signedIn();
    } catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  };
  return (
    <Page title="Create a demo account">
      <form onSubmit={submit} className="card narrow" noValidate>
        <Alert kind="warn">This is a demo with synthetic data. Please don't enter real personal information.</Alert>
        {err && <Alert kind="error">{err.message}</Alert>}
        <Select label="I am joining as" value={f.role} onChange={set('role')}>
          <option value="user">A person using the app</option>
          <option value="professional">A professional (needs admin verification)</option>
        </Select>
        <Field label="Name to show" value={f.display_name} onChange={set('display_name')} error={err?.fields.display_name} autoComplete="nickname" />
        <Field label="Email" type="email" value={f.email} onChange={set('email')} error={err?.fields.email} autoComplete="email" />
        <Field label="Password" type="password" hint="At least 10 characters." value={f.password} onChange={set('password')} error={err?.fields.password} autoComplete="new-password" />
        {f.role === 'professional' && <>
          <Select label="Professional role" value={f.role_type} onChange={set('role_type')}>
            <option value="psychiatrist">Psychiatrist (medical doctor; NMC or State Medical Council)</option>
            <option value="clinical_psychologist">Clinical psychologist (RCI)</option>
            <option value="counsellor">Counsellor (credentials vary)</option>
          </Select>
          <Field label="Registration number" value={f.registration_no} onChange={set('registration_no')} error={err?.fields.registration_no} />
          <TextArea label="Short bio" value={f.bio} onChange={set('bio')} rows={3} />
        </>}
        <div className="field check">
          <input id="adult" type="checkbox" checked={f.adult} onChange={(e) => setF({ ...f, adult: e.target.checked })} aria-invalid={!!err?.fields.adult} aria-describedby={err?.fields.adult ? 'adult-e' : undefined} />
          <label htmlFor="adult">I am 18 or older</label>
          {err?.fields.adult && <p className="field-error" id="adult-e">{err.fields.adult.join(' ')}</p>}
        </div>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p>Already have an account? <Link to="/login">Sign in</Link></p>
      </form>
    </Page>
  );
}
