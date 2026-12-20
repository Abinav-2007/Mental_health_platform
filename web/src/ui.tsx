import { useEffect, useId, useRef, type ReactNode, type InputHTMLAttributes, type TextareaHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { HELP_LINES } from '../../shared/help';

let navigated = false;

export function Page({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} · Mindful (DEMO)`;
    // Move focus to the new heading on in-app navigation, but not on first load, so the skip link stays first.
    if (navigated) h.current?.focus({ preventScroll: true });
    navigated = true;
  }, [title]);
  return (
    <section className="page" aria-labelledby="page-title">
      <div className="page-head">
        <h1 id="page-title" tabIndex={-1} ref={h}>{title}</h1>
        {actions}
      </div>
      {children}
    </section>
  );
}

export const Card = ({ title, children, className = '', headingLevel = 2 }: { title?: ReactNode; children: ReactNode; className?: string; headingLevel?: 2 | 3 }) => {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return <div className={`card ${className}`}>{title && <H className="card-title">{title}</H>}{children}</div>;
};

export function Alert({ kind = 'info', children, onClose }: { kind?: 'info' | 'error' | 'success' | 'warn'; children: ReactNode; onClose?: () => void }) {
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
      {onClose && <button type="button" className="link" onClick={onClose} aria-label="Dismiss message">Dismiss</button>}
    </div>
  );
}

export const Loading = ({ label = 'Loading…' }: { label?: string }) => <p className="muted" role="status" aria-live="polite"><span className="spinner" aria-hidden="true" /> {label}</p>;
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

type FieldProps = { label: string; error?: string[] | string; hint?: string };
const errText = (e?: string[] | string) => (Array.isArray(e) ? e.join(' ') : e);

export function Field({ label, error, hint, ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const msg = errText(error);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="hint" id={`${id}-h`}>{hint}</p>}
      <input id={id} aria-invalid={!!msg} aria-describedby={[hint && `${id}-h`, msg && `${id}-e`].filter(Boolean).join(' ') || undefined} {...rest} />
      {msg && <p className="field-error" id={`${id}-e`}>{msg}</p>}
    </div>
  );
}

export function TextArea({ label, error, hint, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const msg = errText(error);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="hint" id={`${id}-h`}>{hint}</p>}
      <textarea id={id} aria-invalid={!!msg} aria-describedby={[hint && `${id}-h`, msg && `${id}-e`].filter(Boolean).join(' ') || undefined} {...rest} />
      {msg && <p className="field-error" id={`${id}-e`}>{msg}</p>}
    </div>
  );
}

export function Select({ label, error, children, ...rest }: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  const id = useId();
  const msg = errText(error);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} aria-invalid={!!msg} aria-describedby={msg ? `${id}-e` : undefined} {...rest}>{children}</select>
      {msg && <p className="field-error" id={`${id}-e`}>{msg}</p>}
    </div>
  );
}

// A 1–5 single-tap scale rendered as a native radio group (keyboard: arrows).
export function Scale({ label, value, onChange, low, high, name, required }: { label: string; value: number | null; onChange: (v: number) => void; low: string; high: string; name: string; required?: boolean }) {
  return (
    <fieldset className="scale">
      <legend>{label}{!required && <span className="muted"> (optional)</span>}</legend>
      <div className="scale-row">
        <span className="scale-end" aria-hidden="true">{low}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={`scale-opt ${value === n ? 'on' : ''}`}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} aria-label={`${n} of 5${n === 1 ? ` (${low})` : n === 5 ? ` (${high})` : ''}`} />
            <span aria-hidden="true">{n}</span>
          </label>
        ))}
        <span className="scale-end" aria-hidden="true">{high}</span>
      </div>
    </fieldset>
  );
}

export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="modal" aria-labelledby="modal-title" onClose={onClose} onCancel={onClose}>
      <h2 id="modal-title">{title}</h2>
      {open && children}
    </dialog>
  );
}

export function HelpCard({ text }: { text?: string }) {
  return (
    <div className="help-card" role="alert">
      <h2>You deserve support right now</h2>
      <p>{text ?? "If you're in distress or thinking about harming yourself, please contact a person now. This app is not monitored and cannot respond in an emergency."}</p>
      <ul className="help-lines">
        {HELP_LINES.map((l) => (
          <li key={l.number}><a className="btn btn-help" href={l.tel}>Call {l.number}</a> <span>{l.name}. {l.note}.</span></li>
        ))}
      </ul>
    </div>
  );
}

export const Badge = ({ children, kind = 'neutral' }: { children: ReactNode; kind?: 'neutral' | 'good' | 'warn' | 'bad' }) => <span className={`badge badge-${kind}`}>{children}</span>;
