// Weekly report and "accurate and kind" wording (F02, principle 4 and 7).
// Missing days are reported as missing and never filled in (F03).

export const DIMENSIONS = ['mood', 'energy', 'stress', 'anxiety', 'motivation'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
// For stress and anxiety a higher number is harder.
export const HIGHER_IS_HARDER: Record<Dimension, boolean> = { mood: false, energy: false, stress: true, anxiety: true, motivation: false };

export interface CheckinPoint { day: string; mood: number; energy: number; stress: number; anxiety: number; motivation: number }

// Thresholds are unverified defaults and need professional review (L01).
export const HARD_DAY = (c: CheckinPoint) => c.mood <= 2 || c.stress >= 4 || c.anxiety >= 4;
export const SUSTAINED_LOW_DAYS = 3;

export interface DimensionSummary {
  dimension: Dimension;
  average: number | null;
  previousAverage: number | null;
  trend: 'easier' | 'harder' | 'similar' | 'unknown';
  harderDays: number; // days this week that were harder than last week's average
  daysWithData: number;
}

export interface WeeklyReport {
  from: string;
  to: string;
  daysWithData: number;
  missingDays: number;
  dimensions: DimensionSummary[];
  overall: 'easier' | 'harder' | 'similar' | 'unknown' | 'no_data';
  text: string[];
  suggestHelp: boolean;
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function buildWeeklyReport(
  thisWeek: CheckinPoint[],
  lastWeek: CheckinPoint[],
  to: string,
  helped?: { activity: string; day: string } | null,
): WeeklyReport {
  const from = addDays(to, -6);
  const daysWithData = new Set(thisWeek.map((c) => c.day)).size;
  const missingDays = 7 - daysWithData;

  const dimensions: DimensionSummary[] = DIMENSIONS.map((d) => {
    const a = avg(thisWeek.map((c) => c[d]));
    const p = avg(lastWeek.map((c) => c[d]));
    let trend: DimensionSummary['trend'] = 'unknown';
    let harderDays = 0;
    if (a !== null && p !== null) {
      const delta = HIGHER_IS_HARDER[d] ? a - p : p - a; // positive = harder
      trend = delta >= 0.5 ? 'harder' : delta <= -0.5 ? 'easier' : 'similar';
      harderDays = thisWeek.filter((c) => (HIGHER_IS_HARDER[d] ? c[d] > p : c[d] < p)).length;
    }
    return { dimension: d, average: a, previousAverage: p, trend, harderDays, daysWithData };
  });

  const known = dimensions.filter((d) => d.trend !== 'unknown');
  const harder = known.filter((d) => d.trend === 'harder');
  const easier = known.filter((d) => d.trend === 'easier');
  const overall: WeeklyReport['overall'] =
    daysWithData === 0 ? 'no_data' : known.length === 0 ? 'unknown' : harder.length > easier.length ? 'harder' : easier.length > harder.length ? 'easier' : 'similar';

  const moodAvg = dimensions[0].average;
  const suggestHelp = daysWithData > 0 && (overall === 'harder' || (moodAvg !== null && moodAvg <= 2));

  const text: string[] = [];
  const missingLine = missingDays === 0 ? '' : missingDays === 1 ? '1 day has no check-in.' : `${missingDays} days have no check-in.`;

  if (overall === 'no_data') {
    text.push("There are no check-ins this week, so there's nothing to report yet. Skipping is okay; a check-in takes about 20 seconds when you're ready.");
  } else if (overall === 'unknown') {
    text.push(`You checked in on ${daysWithData} of 7 days. There's no earlier week to compare with yet.`);
    if (missingLine) text.push(missingLine);
  } else if (overall === 'harder') {
    const worst = [...harder].sort((a, b) => b.harderDays - a.harderDays)[0];
    const word = HIGHER_IS_HARDER[worst.dimension] ? 'higher' : 'lower';
    text.push(
      `This week looked harder than last: ${worst.dimension} was ${word} on ${worst.harderDays} of the ${daysWithData} days you checked in.` +
        (missingLine ? ` ${missingLine}` : ''),
    );
    text.push("That's useful to notice.");
    if (helped) text.push(`${labelActivity(helped.activity)} seemed to help on ${weekday(helped.day)}.`);
    text.push('If it keeps feeling this heavy, talking to someone can help. The Help button shows who you can contact.');
  } else if (overall === 'easier') {
    const best = easier[0];
    text.push(`This week looked a little lighter than last: ${best.dimension} averaged ${best.average} compared with ${best.previousAverage}.` + (missingLine ? ` ${missingLine}` : ''));
    if (harder.length) text.push(`${cap(harder[0].dimension)} was harder than last week, though.`);
    if (helped) text.push(`${labelActivity(helped.activity)} seemed to help on ${weekday(helped.day)}.`);
  } else {
    text.push(`This week was much like last week across the five areas you track.` + (missingLine ? ` ${missingLine}` : ''));
    if (helped) text.push(`${labelActivity(helped.activity)} seemed to help on ${weekday(helped.day)}.`);
  }
  if (suggestHelp && overall !== 'harder') text.push('Your mood has been low on average. Talking to someone can help; the Help button shows who you can contact.');
  return { from, to, daysWithData, missingDays, dimensions, overall, text, suggestHelp };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });
const LABELS: Record<string, string> = { breathing: 'Breathing', sounds: 'Listening to sounds', focus_game: 'A focus break', thought_record: 'Guided discovery', exercise: 'The daily exercise' };
const labelActivity = (k: string) => LABELS[k] ?? k;

// Sustained hard days: N consecutive check-in days at the lowest mood, ending at the latest check-in. No alert to anyone.
export function sustainedLow(points: CheckinPoint[], today: string): boolean {
  const byDay = new Map(points.map((p) => [p.day, p]));
  for (let i = 0; i < SUSTAINED_LOW_DAYS; i++) {
    const p = byDay.get(addDays(today, -i));
    if (!p || p.mood !== 1) return false;
  }
  return true;
}
