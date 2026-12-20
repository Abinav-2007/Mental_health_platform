import { Link } from 'react-router-dom';
import { Page } from '../ui';

const ITEMS: [string, string, string][] = [
  ['/me/dashboard', 'Dashboard', 'Your weekly report, trends and what helps you.'],
  ['/me/about', 'About me', 'What the app thinks it knows about you. Edit or remove anything.'],
  ['/me/consent', 'Consent centre', 'Choose what may be sent to AI or shared with a professional.'],
  ['/me/sessions', 'Professional sessions', 'Book a session, manage share packs and see remarks.'],
  ['/events', 'Events near you', 'Curated local events. Your location stays on this device.'],
  ['/me/settings', 'Settings and your data', 'Goals, app lock, reminders, export, delete and data requests.'],
];

export function MePage() {
  return (
    <Page title="Me">
      <ul className="tiles">
        {ITEMS.map(([to, t, d]) => <li key={to}><Link className="tile" to={to}><strong>{t}</strong><span>{d}</span></Link></li>)}
      </ul>
    </Page>
  );
}
