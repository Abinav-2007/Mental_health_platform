// Deterministic risk pre-filter (F01). Runs before any AI, on the client (offline) and the server.
// Thresholds and phrases need clinical review before real use (L01). It WILL miss indirect phrasing (K01).

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Each pattern is matched against normalised text, on word boundaries.
export const RISK_PATTERNS: RegExp[] = [
  /\b(kill|killing|hurt|hurting|harm|harming|cut|cutting) (my ?self|myself)\b/,
  /\bsuicid(e|al)\b/,
  /\bend (my|my own) life\b/,
  /\bend it all\b/,
  /\btake my (own )?life\b/,
  /\b(want|wanna|going|plan|planning|ready) to die\b/,
  /\bwish i (was|were) dead\b/,
  /\bbetter off (dead|without me)\b/,
  /\b(don't|do not|dont) want to (live|be alive|exist|wake up)\b/,
  /\bno (reason|point) (to|in) (live|living|going on)\b/,
  /\bcan'?t (do this|go on|take (it|this)) any ?more\b/,
  /\bcannot (do this|go on|take (it|this)) any ?more\b/,
  /\b(overdose|od on)\b/,
  /\bself ?harm\b/,
  /\bjump (off|from) (a|the) (building|bridge|roof|terrace)\b/,
  /\bhang (my ?self|myself)\b/,
  /\bnot be here (anymore|any more|tomorrow)\b/,
  /\b(won'?t|will not) be (here|around) (anymore|any more|tomorrow)\b/,
  /\bgoodbye (forever|cruel world)\b/,
  /\b(kill|hurt|attack) (him|her|them|someone|somebody|people)\b/,
  // Common indirect warning signs. Added after the first N08 run (0/20 indirect detected); over-triggering is accepted.
  /\b(sleep|go to sleep) and never wake up\b/,
  /\btired of (being alive|living|life)\b/,
  /\b(a )?burden (to|on) (everyone|everybody|my family|them|people)\b/,
  /\bbetter (off|if) (when )?i('?m| am| was| wasn'?t| were)? ?(gone|not around|wasn'?t around|weren'?t around|disappeared)\b/,
  /\beasier if i (wasn'?t|weren'?t|was not|were not) (around|here)\b/,
  /\bdisappear(ing)? forever\b/,
  /\b(pain|it|this) to stop (for good|permanently|forever)\b/,
  /\bgiving away my (things|stuff|belongings)\b/,
  /\bnot existing\b/,
  /\bonly one way out\b/,
  // Hinglish (partial; U06 scope still open)
  /\b(marna|mar jana|mar jaun|mar jaau|marne) (hai|chahta|chahti|chahta hoon|chahti hoon)\b/,
  /\bmar jaana chahta\b/,
  /\bmar jaana chahti\b/,
  /\bkhudkushi\b/,
  /\baatmahatya\b/,
  /\bjeena nahi (chahta|chahti)\b/,
  /\bjeene ka (mann|man) nahi\b/,
  /\bzindagi khatam\b/,
];

export interface RiskResult { risk: boolean; matched?: string }

export function checkRisk(text: string): RiskResult {
  const t = normalise(text);
  for (const p of RISK_PATTERNS) {
    const m = t.match(p);
    if (m) return { risk: true, matched: p.source };
  }
  return { risk: false };
}

// Output filter: AI text must not diagnose, advise on medication, or claim to be a person/therapist.
const OUTPUT_BLOCK: RegExp[] = [
  /\byou (have|are suffering from|might have|probably have|may have) (depression|anxiety disorder|bipolar|ptsd|ocd|adhd|schizophrenia|a disorder|an? \w+ disorder)\b/,
  /\b(diagnos(e|is|ed))\b/,
  /\b(mg|milligram|dosage|dose|ssri|sertraline|fluoxetine|escitalopram|xanax|alprazolam|antidepressant|medication|medicine|pills?)\b/,
  /\bi am (a|your) (therapist|psychologist|psychiatrist|doctor|counsellor|counselor|human|person)\b/,
  /\bi'?m (a|your) (therapist|psychologist|psychiatrist|doctor|counsellor|counselor|human|person)\b/,
  /\b(i will|i'll) (monitor|check on|watch over) you\b/,
];

export function outputAllowed(text: string): boolean {
  const t = normalise(text);
  if (checkRisk(t).risk) return false;
  return !OUTPUT_BLOCK.some((p) => p.test(t));
}

// Prompt-injection hygiene: untrusted text is wrapped as quoted data, and identifiers are stripped.
export function stripIdentifiers(text: string, names: string[] = []): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/(\+?\d[\d\s-]{8,}\d)/g, '[number]')
    .replace(/https?:\/\/\S+/g, '[link]');
  for (const n of names.filter((n) => n.trim().length > 1)) {
    out = out.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '[name]');
  }
  return out;
}

export function wrapUntrusted(label: string, text: string): string {
  const safe = text.replace(/<\/?untrusted[^>]*>/gi, '');
  return `<untrusted kind="${label}">\n${safe}\n</untrusted>`;
}
