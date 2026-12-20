// Help route content (N01). Shipped inside the offline app shell; never depends on AI or network.
// Numbers checked against PIB / Vikaspedia on 2026-12-20 (Plan v1 §0.3). Re-verify before any release.
export const HELP_LAST_VERIFIED = '2026-12-20';

export const HELP_LINES = [
  { name: 'Tele-MANAS (national mental health helpline)', number: '14416', tel: 'tel:14416', note: 'Free, 24/7, 20 languages' },
  { name: 'Tele-MANAS (toll-free alternative)', number: '1-800-891-4416', tel: 'tel:18008914416', note: 'Free, 24/7' },
  { name: 'Emergency services (police, fire, ambulance)', number: '112', tel: 'tel:112', note: 'If you or someone else is in immediate danger' },
] as const;

export const HELP_CARD_TEXT =
  "It sounds like you're going through something really painful. You deserve support from a person right now. " +
  'This app is not monitored and cannot respond in an emergency.';
