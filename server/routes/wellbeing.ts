// Dashboard, adaptive check-in questions, daily exercise, quotes and library (F02, F03, F11, F12, F13).
import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Pool, Db } from '../db/pool.js';
import { h, parse } from '../http.js';
import { packsIncluding } from '../lineage.js';
import { me, requireRole } from '../authz.js';
import { addDays, buildWeeklyReport, HARD_DAY, sustainedLow, type CheckinPoint } from '../../shared/wording.js';
import { day as daySchema } from '../../shared/schemas.js';
import type { AiGateway } from '../ai/gateway.js';

const pick = <T extends { id: string }>(items: T[], seed: string): T[] =>
  [...items].sort((a, b) => hash(seed + a.id) - hash(seed + b.id));
const hash = (s: string) => createHash('sha256').update(s).digest().readUInt32BE(0);

export async function checkins(db: Db, userId: string, from: string, to: string): Promise<(CheckinPoint & Record<string, unknown>)[]> {
  const { rows } = await db.query(
    `select id, data from records where user_id = $1 and kind = 'checkin' and data->>'day' between $2 and $3 order by data->>'day'`,
    [userId, from, to],
  );
  return rows.map((r) => ({ ...r.data, id: r.id }));
}

async function activityLogs(db: Db, userId: string, from: string, to: string) {
  const { rows } = await db.query(
    `select data from records where user_id = $1 and kind = 'activity_log' and data->>'day' between $2 and $3`,
    [userId, from, to],
  );
  return rows.map((r) => r.data as { activity: string; day: string; before?: number | null; after?: number | null });
}

const todayQuery = z.object({ today: daySchema, hour: z.coerce.number().int().min(0).max(23).default(12) });

export function wellbeingRoutes(pool: Pool, gateway: AiGateway) {
  const r = Router();
  r.use(requireRole('user'));

  r.get('/dashboard', h(async (req, res) => {
    const u = me(req);
    const { today } = parse(todayQuery, req.query);
    const series = await checkins(pool, u.id, addDays(today, -59), today);
    const logs = await activityLogs(pool, u.id, addDays(today, -59), today);
    // Report on the 7 days ending today once today's check-in exists, otherwise ending yesterday.
    const end = series.some((c) => c.day === today) ? today : addDays(today, -1);
    const thisWeek = series.filter((c) => c.day >= addDays(end, -6) && c.day <= end);
    const lastWeek = series.filter((c) => c.day >= addDays(end, -13) && c.day <= addDays(end, -7));

    // "What helps me": mood on the day after an activity vs. overall average. Observation, not proof of cause.
    const moodByDay = new Map(series.map((c) => [c.day, c.mood]));
    const overall = series.length ? series.reduce((a, c) => a + c.mood, 0) / series.length : null;
    const byActivity = new Map<string, number[]>();
    for (const l of logs) {
      const next = moodByDay.get(addDays(l.day, 1));
      if (next === undefined) continue;
      byActivity.set(l.activity, [...(byActivity.get(l.activity) ?? []), next]);
    }
    const helps = [...byActivity.entries()].map(([activity, moods]) => ({
      activity, times: moods.length, mood_next_day: Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10,
    })).sort((a, b) => b.mood_next_day - a.mood_next_day);
    // N09: your own before/after taps, where both were given.
    const deltas = new Map<string, number[]>();
    for (const l of logs) if (l.before && l.after) deltas.set(l.activity, [...(deltas.get(l.activity) ?? []), l.after - l.before]);
    const beforeAfter = [...deltas.entries()].map(([activity, d]) => ({
      activity, times: d.length, avg_change: Math.round((d.reduce((a, b) => a + b, 0) / d.length) * 10) / 10,
    })).sort((a, b) => b.avg_change - a.avg_change);

    // Best activity this week whose next-day mood beat the overall average, for the report's "seemed to help" line.
    const helped = logs
      .filter((l) => l.day >= addDays(end, -7) && overall !== null && (moodByDay.get(addDays(l.day, 1)) ?? 0) > overall)
      .sort((a, b) => (moodByDay.get(addDays(b.day, 1)) ?? 0) - (moodByDay.get(addDays(a.day, 1)) ?? 0))[0] ?? null;

    const report = buildWeeklyReport(thisWeek, lastWeek, end, helped);
    const todayCheckin = series.find((c) => c.day === today) ?? null;
    const hardToday = todayCheckin ? HARD_DAY(todayCheckin) : false;

    const quotes = (await pool.query(`select id, body from content_items where type = 'quote' and active`)).rows;
    const pool_ = quotes.filter((q) => (hardToday ? q.body.tone === 'gentle' : true));
    const quote = pool_.length ? pick(pool_, today)[0].body : null;

    const activeDays = (n: number) => new Set(logs.filter((l) => l.day > addDays(today, -n)).map((l) => l.day)).size;

    const habits = (await pool.query(`select id, data from records where user_id = $1 and kind = 'habit' and not coalesce((data->>'archived')::boolean, false)`, [u.id])).rows;
    const ticks = (await pool.query(`select data from records where user_id = $1 and kind = 'habit_tick' and data->>'day' between $2 and $3 and (data->>'done')::boolean`, [u.id, addDays(today, -6), today])).rows;

    res.json({
      today,
      report,
      series: series.filter((c) => c.day > addDays(today, -28)).map(({ day, mood, energy, stress, anxiety, motivation }) => ({ day, mood, energy, stress, anxiety, motivation })),
      checked_in_today: !!todayCheckin,
      hard_today: hardToday,
      sustained_low: sustainedLow(series, today),
      quote,
      exercise_rate: { last7: activeDays(7), last30: activeDays(30) },
      what_helps: { overall_mood: overall === null ? null : Math.round(overall * 10) / 10, activities: helps, before_after: beforeAfter },
      habits: habits.map((x) => ({ id: x.id, name: x.data.name, days_done: ticks.filter((t) => t.data.habit_id === x.id).map((t) => t.data.day) })),
    });
  }));

  // Adaptive check-in (F03): 5 core + 3 optional standard on the client; up to 5 personalised from the reviewed bank.
  r.get('/checkin/questions', h(async (req, res) => {
    const u = me(req);
    const { today } = parse(todayQuery, req.query);
    const user = (await pool.query('select goals from users where id = $1', [u.id])).rows[0];
    const topics = new Set<string>(user.goals);
    const confirmed = await pool.query(`select topic from profile_items where user_id = $1 and status = 'confirmed' and topic is not null`, [u.id]);
    confirmed.rows.forEach((x) => topics.add(x.topic));
    const bank = (await pool.query(
      `select id, body from content_items q where type = 'question' and active
         and not exists (select 1 from question_suppressions s where s.user_id = $1 and s.question_id = q.id)`, [u.id])).rows;
    // The same sensitive topic is asked at most once a week.
    const recent = await checkins(pool, u.id, addDays(today, -6), addDays(today, -1));
    const askedIds = new Set(recent.flatMap((c) => ((c.personalised as { question_id: string }[]) ?? []).map((p) => p.question_id)));
    const askedSensitiveTopics = new Set(bank.filter((q) => askedIds.has(q.id) && q.body.sensitive).map((q) => q.body.topic));
    const eligible = bank.filter((q) => topics.has(q.body.topic) && !(q.body.sensitive && askedSensitiveTopics.has(q.body.topic)));
    const chosen: { id: string; body: { text: string; topic: string; sensitive: boolean } }[] = [];
    const sensitiveToday = new Set<string>();
    for (const q of pick(eligible, `${u.id}:${today}`)) {
      if (chosen.length >= 5) break;
      if (q.body.sensitive && sensitiveToday.has(q.body.topic)) continue;
      if (q.body.sensitive) sensitiveToday.add(q.body.topic);
      chosen.push(q);
    }
    const questions = chosen.map((q) => ({ id: q.id, topic: q.body.topic, text: q.body.text }));
    let notice: string | undefined;
    let source: 'ai' | 'rules' = 'rules';
    if (questions.length) {
      const out = await gateway.run({
        userId: u.id,
        purpose: 'personalise_question',
        system: 'Rephrase each check-in question warmly and briefly (max 15 words), same meaning, answerable on a 1 to 5 scale. Do not add new topics.',
        instruction: 'Return {"texts": [string, ...]} with one rephrased question per input line, in order.',
        untrusted: [{ label: 'questions', text: questions.map((q) => q.text).join('\n') }],
        parse: (raw) => {
          const v = z.object({ texts: z.array(z.string().min(3).max(160)).length(questions.length) }).parse(JSON.parse(raw));
          return v.texts;
        },
        textOf: (t) => t.join('\n'),
        fallback: () => questions.map((q) => q.text),
      });
      out.output.forEach((t, i) => (questions[i].text = t));
      notice = out.notice;
      source = out.source;
    }
    res.json({ questions, source, notice });
  }));

  r.post('/checkin/questions/:id/suppress', h(async (req, res) => {
    const u = me(req);
    const id = parse(z.string().uuid(), req.params.id);
    await pool.query('insert into question_suppressions (user_id, question_id) select $1, id from content_items where id = $2 and type = $3 on conflict do nothing', [u.id, id, 'question']);
    res.json({ ok: true });
  }));

  // Daily exercise (F11): rules choose from the curated library; AI only tailors the wording, with consent.
  r.get('/exercise/today', h(async (req, res) => {
    const u = me(req);
    const { today, hour } = parse(todayQuery, req.query);
    const user = (await pool.query('select goals from users where id = $1', [u.id])).rows[0];
    const recent = await checkins(pool, u.id, addDays(today, -2), today);
    const gentle = recent.some(HARD_DAY);
    const time = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    const all = (await pool.query(`select id, body from content_items where type = 'exercise' and active`)).rows;
    if (!all.length) { res.json({ exercise: null }); return; }
    let cands = all.filter((e) => e.body.time === 'any' || e.body.time === time);
    if (gentle) cands = cands.filter((e) => e.body.intensity === 'gentle');
    const goalMatch = cands.filter((e) => (e.body.goals as string[]).some((g) => user.goals.includes(g)));
    const chosen = pick(goalMatch.length ? goalMatch : cands.length ? cands : all, `${u.id}:${today}`)[0];
    const out = await gateway.run({
      userId: u.id,
      purpose: 'daily_task',
      system: 'Tailor the wording of a short wellbeing exercise to the user\'s goals. Keep it under 50 words, kind, no clinical claims.',
      instruction: `User goals: ${user.goals.join(', ') || 'none set'}. Recent days were ${gentle ? 'hard, so keep it gentle' : 'ordinary'}. Return {"text": string}.`,
      untrusted: [{ label: 'exercise', text: chosen.body.text }],
      parse: (raw) => z.object({ text: z.string().min(10).max(400) }).parse(JSON.parse(raw)).text,
      textOf: (t) => t,
      fallback: () => chosen.body.text as string,
    });
    const done = await pool.query(
      `select 1 from records where user_id = $1 and kind = 'activity_log' and data->>'day' = $2 and data->>'activity' = 'exercise' limit 1`, [u.id, today]);
    res.json({ exercise: { id: chosen.id, title: chosen.body.title, kind: chosen.body.kind, text: out.output }, source: out.source, notice: out.notice, done_today: done.rows.length > 0 });
  }));

  r.get('/library/sounds', h(async (_req, res) => {
    const { rows } = await pool.query(`select id, body from content_items where type = 'sound' and active order by body->>'title'`);
    res.json({ sounds: rows.map((x) => ({ id: x.id, ...x.body })) });
  }));

  r.put('/goals', h(async (req, res) => {
    const u = me(req);
    const { goals } = parse(z.object({ goals: z.array(z.enum(['sleep', 'stress', 'focus', 'relationships', 'mood', 'exercise', 'work', 'study'])).max(8) }), req.body);
    await pool.query('update users set goals = $2 where id = $1', [u.id, [...new Set(goals)]]);
    res.json({ ok: true });
  }));

  r.get('/records/:id/shares', h(async (req, res) => {
    const u = me(req);
    const id = parse(z.string().uuid(), req.params.id);
    res.json({ packs: await packsIncluding(pool, u.id, id) });
  }));

  return r;
}
