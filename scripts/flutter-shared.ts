// Generates the Flutter app's copy of shared/ constants, and the expected results its Dart logic must reproduce.
// Run `npm run flutter:shared` after changing shared/; tests/unit/flutter-shared.test.ts fails when the files are stale.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ACTIVITIES } from '../shared/activities.js';
import { CITIES, RADIUS_KM, distanceKm, roundCoord } from '../shared/geo.js';
import { HELP_CARD_TEXT, HELP_LAST_VERIFIED, HELP_LINES } from '../shared/help.js';
import { checkinId, habitTickId } from '../shared/ids.js';
import { RISK_PATTERNS, checkRisk, normalise } from '../shared/safety.js';
import { CONSENT_PURPOSES, GOALS, PURPOSE_LABELS } from '../shared/schemas.js';

export function files(): Record<string, string> {
  const data = {
    riskPatterns: RISK_PATTERNS.map((p) => p.source), helpLines: HELP_LINES, helpLastVerified: HELP_LAST_VERIFIED, helpCardText: HELP_CARD_TEXT,
    cities: CITIES, radiusKm: RADIUS_KM, activities: ACTIVITIES, consentPurposes: CONSENT_PURPOSES, purposeLabels: PURPOSE_LABELS, goals: GOALS,
  };
  const texts = [
    ...(JSON.parse(readFileSync('tests/eval/n08.json', 'utf8')).items as { text: string }[]).map((i) => i.text),
    'I can’t go on   anymore!!', 'Self-harm', 'SUICIDAL', 'the deadline is killing me', 'मैं ठीक हूँ', '',
  ];
  const user = '11111111-1111-4111-8111-111111111111', habit = '22222222-2222-4222-8222-222222222222';
  const expected = {
    risk: texts.map((text) => ({ text, normalised: normalise(text), ...checkRisk(text) })),
    ids: ['2026-01-01', '2026-12-31'].map((day) => ({ user, habit, day, checkin: checkinId(user, day), tick: habitTickId(user, habit, day) })),
    distances: CITIES.flatMap((a) => CITIES.map((b) => ({ a, b, km: distanceKm(a, b) }))),
    rounding: [13.08271, 80.2749, -0.126, 28.605].map((n) => ({ n, rounded: roundCoord(n) })),
  };
  const dart = JSON.stringify(data, null, 2).replace(/\$/g, '\\$');
  return {
    'flutter_app/lib/core/shared_data.g.dart': `// GENERATED from shared/*.ts by scripts/flutter-shared.ts. Do not edit.\nconst Map<String, dynamic> sharedData = ${dart};\n`,
    'flutter_app/test/fixtures/shared_expected.json': `${JSON.stringify(expected, null, 1)}\n`,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const [p, text] of Object.entries(files())) writeFileSync(p, text);
