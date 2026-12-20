import { HELP_LAST_VERIFIED, HELP_LINES } from '../../../shared/help';
import { Card, Page } from '../ui';

// Always reachable, including offline and signed out (N01). No AI, no network, no person on duty needed.
export function HelpPage() {
  return (
    <Page title="Help">
      <div className="help-card">
        <h2>If you're in danger or thinking about harming yourself</h2>
        <p>Please contact a person now. <strong>This app is not monitored</strong> and nobody here can respond in an emergency.</p>
        <ul className="help-lines">
          {HELP_LINES.map((l) => (
            <li key={l.number}><a className="btn btn-help" href={l.tel}>Call {l.number}</a> <span><strong>{l.name}</strong>. {l.note}.</span></li>
          ))}
        </ul>
      </div>
      <Card title="Other things that can help">
        <ul>
          <li>Tell someone you trust how you're feeling: a friend, family member, teacher or colleague.</li>
          <li>If you can, go to the nearest hospital emergency department.</li>
          <li>Try slow breathing for a minute: in for four counts, out for six.</li>
        </ul>
      </Card>
      <p className="muted">Numbers last checked {HELP_LAST_VERIFIED}. This page works offline.</p>
    </Page>
  );
}
