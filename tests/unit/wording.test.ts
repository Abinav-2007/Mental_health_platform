import { describe, expect, it } from 'vitest';
import { addDays, buildWeeklyReport, sustainedLow, type CheckinPoint } from '../../shared/wording.js';

const to = '2026-12-20';
const pt = (day: string, mood: number, stress: number): CheckinPoint => ({ day, mood, energy: mood, stress, anxiety: stress, motivation: mood });
const BANNED = /great job|awesome|positive energy|keep it up|amazing|!/i;

describe('accurate-and-kind weekly wording (F02)', () => {
  // Worsening week: 5 check-ins, 2 missing days, stress up.
  const last = [0, 1, 2, 3, 4, 5, 6].map((i) => pt(addDays(to, -7 - i), 4, 2));
  const thisW = [0, 1, 3, 4, 6].map((i) => pt(addDays(to, -i), 2, 4));
  const r = buildWeeklyReport(thisW, last, to, { activity: 'breathing', day: addDays(to, -3) });

  it('describes a worsening week truthfully', () => {
    expect(r.overall).toBe('harder');
    expect(r.text.join(' ')).toMatch(/harder than last/);
    expect(r.text.join(' ')).toMatch(/on 5 of the 5 days you checked in/);
  });
  it('reports missing days and never fills them in', () => {
    expect(r.missingDays).toBe(2);
    expect(r.daysWithData).toBe(5);
    expect(r.text.join(' ')).toMatch(/2 days have no check-in/);
  });
  it('is never falsely positive', () => expect(r.text.join(' ')).not.toMatch(BANNED));
  it('points to help and mentions what helped', () => {
    expect(r.suggestHelp).toBe(true);
    expect(r.text.join(' ')).toMatch(/talking to someone can help/);
    expect(r.text.join(' ')).toMatch(/Breathing seemed to help on Thursday/);
  });
  it('handles an empty week without judgement', () => {
    const e = buildWeeklyReport([], last, to);
    expect(e.overall).toBe('no_data');
    expect(e.missingDays).toBe(7);
    expect(e.text.join(' ')).not.toMatch(BANNED);
  });
  it('handles an easier week without exaggeration', () => {
    const e = buildWeeklyReport(last.map((p, i) => ({ ...p, day: addDays(to, -i) })), thisW.map((p, i) => ({ ...p, day: addDays(to, -7 - i) })), to);
    expect(e.overall).toBe('easier');
    expect(e.text.join(' ')).not.toMatch(BANNED);
  });
  it('first week has nothing to compare with', () => {
    expect(buildWeeklyReport(thisW, [], to).overall).toBe('unknown');
  });
});

describe('sustained hard days', () => {
  it('needs three consecutive lowest-mood days ending today', () => {
    expect(sustainedLow([pt(to, 1, 5), pt(addDays(to, -1), 1, 5), pt(addDays(to, -2), 1, 5)], to)).toBe(true);
    expect(sustainedLow([pt(to, 1, 5), pt(addDays(to, -2), 1, 5), pt(addDays(to, -3), 1, 5)], to)).toBe(false);
    expect(sustainedLow([pt(to, 2, 5), pt(addDays(to, -1), 1, 5), pt(addDays(to, -2), 1, 5)], to)).toBe(false);
  });
});
