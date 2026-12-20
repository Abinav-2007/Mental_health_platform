import { describe, expect, it } from 'vitest';
import { chatRules, detectEmotion, detectTopics, reflectRules } from '../../server/ai/rules.js';
import { checkinId, habitTickId } from '../../shared/ids.js';
import { distanceKm, CITIES, roundCoord } from '../../shared/geo.js';
import { outputAllowed } from '../../shared/safety.js';

describe('AI-off rules (N05)', () => {
  it('reflects with a possible emotion, themes and activities', () => {
    const r = reflectRules('Work was so stressful, the deadline and my manager. I could not sleep.');
    expect(r.possible_emotion).toBe('stressed');
    expect(r.themes).toEqual(expect.arrayContaining(['work', 'sleep']));
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect(r.summary).toMatch(/^You wrote about:/);
  });
  it('returns null emotion when nothing stands out', () => expect(detectEmotion('The bus was on time.')).toBeNull());
  it('detects topics on word boundaries', () => expect(detectTopics('I love my network')).not.toContain('work'));
  it('chat rules stay within scope and pass the output filter', () => {
    for (const m of ['how do I use the journal?', 'I feel so lonely tonight', 'hello']) expect(outputAllowed(chatRules(m))).toBe(true);
  });
});

describe('ids and geo', () => {
  it('deterministic ids collide across devices for the same day', () => {
    expect(checkinId('u1', '2026-12-20')).toBe(checkinId('u1', '2026-12-20'));
    expect(checkinId('u1', '2026-12-20')).not.toBe(checkinId('u2', '2026-12-20'));
    expect(habitTickId('u', 'h', '2026-12-20')).not.toBe(habitTickId('u', 'h', '2026-12-21'));
  });
  it('50 km radius separates cities', () => {
    const [chennai, bengaluru] = CITIES;
    expect(distanceKm(chennai, bengaluru)).toBeGreaterThan(250);
    expect(distanceKm(chennai, { lat: chennai.lat + 0.1, lng: chennai.lng })).toBeLessThan(50);
    expect(roundCoord(13.08274)).toBe(13.08);
  });
});
