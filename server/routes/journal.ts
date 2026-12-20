// Journal reflection (F09), About me (N03), chat (F01) and the consent centre (N02).
import { Router } from 'express';
import { z } from 'zod';
import type { Pool } from '../db/pool.js';
import { tx } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { me, requireRole } from '../authz.js';
import type { AiGateway } from '../ai/gateway.js';
import { chatRules, EMOTIONS, reflectRules, TOPICS, type Reflection } from '../ai/rules.js';
import { ACTIVITY_KEYS, type ActivityKey } from '../../shared/activities.js';
import { CONSENT_PURPOSES } from '../../shared/schemas.js';
import { consentVersion, currentConsents, recordConsent } from '../consent.js';
import { audit } from '../audit.js';
import { HELP_CARD_TEXT } from '../../shared/help.js';
import { checkRisk } from '../../shared/safety.js';

const uuid = z.string().uuid();

export function journalRoutes(pool: Pool, gateway: AiGateway) {
  const r = Router();
  r.use(requireRole('user'));

  r.get('/reflections', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query('select * from reflections where user_id = $1 order by created_at desc', [u.id]);
    res.json({ reflections: rows });
  }));

  // "Reflect on this": opt-in per entry. Sent to AI only under P1 consent; otherwise rules (AI-off parity).
  r.post('/journal/:id/reflect', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const rec = (await pool.query(`select data from records where id = $1 and user_id = $2 and kind = 'journal'`, [id, u.id])).rows[0];
    if (!rec) throw new HttpError(404, 'Entry not found. If you wrote it offline, it will be available once it has synced.');
    const text = `${rec.data.title ? rec.data.title + '\n' : ''}${rec.data.body}`;
    const out = await gateway.run<Reflection>({
      userId: u.id,
      purpose: 'reflect',
      system:
        `Help the user reflect on one journal entry. "summary": 1-2 sentences gathering their thoughts, second person. ` +
        `"possible_emotion": one of ${EMOTIONS.join(', ')} or null. "suggestions": 1-2 of ${ACTIVITY_KEYS.join(', ')}. ` +
        `"themes": zero or more of ${Object.keys(TOPICS).join(', ')}.`,
      instruction: 'Return {"summary": string, "possible_emotion": string|null, "suggestions": string[], "themes": string[]}.',
      untrusted: [{ label: 'journal_entry', text }],
      names: [u.display_name],
      parse: (raw) => z.object({
        summary: z.string().min(5).max(500),
        possible_emotion: z.enum(EMOTIONS as [string, ...string[]]).nullable(),
        suggestions: z.array(z.enum(ACTIVITY_KEYS as [ActivityKey, ...ActivityKey[]])).min(1).max(3),
        themes: z.array(z.enum(Object.keys(TOPICS) as [string, ...string[]])).max(4),
      }).parse(JSON.parse(raw)),
      textOf: (o) => o.summary,
      fallback: () => reflectRules(text),
    });
    if (out.risk) { res.json({ risk: true, help: HELP_CARD_TEXT }); return; }
    const refl = await tx(pool, async (c) => {
      // The entry may have been deleted while we were working; never write orphaned derived data.
      const still = await c.query('select 1 from records where id = $1 and user_id = $2 for update', [id, u.id]);
      if (!still.rows.length) throw new HttpError(409, 'The entry was deleted, so nothing was saved.');
      await c.query('delete from reflections where record_id = $1 and user_id = $2', [id, u.id]);
      const { rows } = await c.query(
        `insert into reflections (user_id, record_id, summary, possible_emotion, suggestions, mode, consent_version)
         values ($1,$2,$3,$4,$5,$6,$7) returning *`,
        [u.id, id, out.output.summary, out.output.possible_emotion, out.output.suggestions, out.source === 'ai' ? 'gemini' : 'rules', await consentVersion(c, u.id)],
      );
      const suppressed = new Set((await c.query('select topic from profile_suppressions where user_id = $1', [u.id])).rows.map((x) => x.topic));
      for (const topic of out.output.themes.filter((t) => !suppressed.has(t))) {
        let item = (await c.query('select id from profile_items where user_id = $1 and topic = $2', [u.id, topic])).rows[0];
        if (!item) {
          item = (await c.query(`insert into profile_items (user_id, label, topic, status, origin) values ($1,$2,$3,'possible','inferred') returning id`,
            [u.id, TOPICS[topic].label, topic])).rows[0];
        }
        await c.query('insert into profile_item_sources (profile_item_id, record_id) values ($1,$2) on conflict do nothing', [item.id, id]);
      }
      return rows[0];
    });
    res.json({ reflection: refl, source: out.source, notice: out.notice });
  }));

  // Confirm, correct or dismiss the "possible" emotion. Confirmed/corrected emotions become About me items.
  r.patch('/reflections/:id', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const b = parse(z.object({
      emotion_status: z.enum(['confirmed', 'corrected', 'dismissed']),
      corrected_emotion: z.string().trim().min(1, 'Name the feeling').max(40).optional(),
    }), req.body);
    if (b.emotion_status === 'corrected' && !b.corrected_emotion) throw new HttpError(400, 'Please name the feeling.', { corrected_emotion: ['Required'] });
    await tx(pool, async (c) => {
      const refl = (await c.query('select * from reflections where id = $1 and user_id = $2 for update', [id, u.id])).rows[0];
      if (!refl) throw new HttpError(404, 'Reflection not found.');
      await c.query('update reflections set emotion_status = $2, corrected_emotion = $3 where id = $1', [id, b.emotion_status, b.corrected_emotion ?? null]);
      // Drop any earlier emotion item sourced from this entry; a correction replaces it.
      await c.query(
        `delete from profile_item_sources s using profile_items p where s.profile_item_id = p.id and p.user_id = $1 and p.topic like 'emotion:%' and s.record_id = $2`,
        [u.id, refl.record_id]);
      const emotion = b.emotion_status === 'confirmed' ? refl.possible_emotion : b.emotion_status === 'corrected' ? b.corrected_emotion!.toLowerCase() : null;
      if (emotion) {
        const topic = `emotion:${emotion}`;
        let item = (await c.query('select id from profile_items where user_id = $1 and topic = $2', [u.id, topic])).rows[0];
        if (!item) item = (await c.query(`insert into profile_items (user_id, label, topic, status, origin) values ($1,$2,$3,'confirmed','inferred') returning id`,
          [u.id, `Sometimes feels ${emotion}`, topic])).rows[0];
        else await c.query(`update profile_items set status = 'confirmed', updated_at = now() where id = $1`, [item.id]);
        await c.query('insert into profile_item_sources (profile_item_id, record_id) values ($1,$2) on conflict do nothing', [item.id, refl.record_id]);
      }
      await c.query(`delete from profile_items p where p.user_id = $1 and p.origin = 'inferred' and not exists (select 1 from profile_item_sources s where s.profile_item_id = p.id)`, [u.id]);
    });
    res.json({ ok: true });
  }));

  r.get('/profile', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query(
      `select p.id, p.label, p.topic, p.status, p.origin, p.updated_at,
              coalesce(json_agg(json_build_object('id', r.id, 'title', r.data->>'title', 'written_at', r.data->>'written_at')) filter (where r.id is not null), '[]') as sources
         from profile_items p
         left join profile_item_sources s on s.profile_item_id = p.id
         left join records r on r.id = s.record_id
        where p.user_id = $1 group by p.id order by p.status, p.updated_at desc`, [u.id]);
    res.json({ items: rows, topics: Object.fromEntries(Object.entries(TOPICS).map(([k, v]) => [k, v.label])) });
  }));

  r.post('/profile', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({ label: z.string().trim().min(2, 'Write a short statement').max(120), topic: z.enum(Object.keys(TOPICS) as [string, ...string[]]).nullable().default(null) }), req.body);
    const { rows } = await pool.query(`insert into profile_items (user_id, label, topic, status, origin) values ($1,$2,$3,'confirmed','user') returning id`, [u.id, b.label, b.topic]);
    res.status(201).json({ id: rows[0].id });
  }));

  // A user edit always outranks an inference: the item becomes confirmed and keeps the user's wording.
  r.patch('/profile/:id', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const b = parse(z.object({ label: z.string().trim().min(2).max(120).optional(), status: z.literal('confirmed').optional() }), req.body);
    const { rowCount } = await pool.query(
      `update profile_items set label = coalesce($3, label), status = 'confirmed', updated_at = now() where id = $1 and user_id = $2`, [id, u.id, b.label ?? null]);
    if (!rowCount) throw new HttpError(404, 'Item not found.');
    res.json({ ok: true });
  }));

  r.delete('/profile/:id', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const { rows } = await pool.query('delete from profile_items where id = $1 and user_id = $2 returning topic', [id, u.id]);
    if (!rows.length) throw new HttpError(404, 'Item not found.');
    if (rows[0].topic) await pool.query('insert into profile_suppressions (user_id, topic) values ($1,$2) on conflict do nothing', [u.id, rows[0].topic]);
    res.json({ ok: true });
  }));

  r.get('/chat', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query('select id, role, text, mode, created_at from chat_messages where user_id = $1 order by created_at, id', [u.id]);
    res.json({ messages: rows });
  }));

  r.post('/chat', h(async (req, res) => {
    const u = me(req);
    const { text } = parse(z.object({ text: z.string().trim().min(1, 'Type a message').max(2000) }), req.body);
    // Earlier messages that triggered the help card are never sent to the AI as context.
    const history = (await pool.query('select role, text from chat_messages where user_id = $1 and role <> $2 order by created_at desc limit 6', [u.id, 'help'])).rows
      .reverse().filter((m) => !checkRisk(m.text).risk);
    await pool.query('insert into chat_messages (user_id, role, text, mode) values ($1,$2,$3,$4)', [u.id, 'user', text, 'user']);
    const out = await gateway.run({
      userId: u.id,
      purpose: 'chat',
      system: 'Help the user reflect, explain how to use the app, suggest one app activity (breathing, sounds, focus break, guided discovery, daily exercise), or summarise what they said. Keep replies under 90 words.',
      instruction: 'Return {"reply": string}.',
      untrusted: [{ label: 'recent_conversation', text: history.map((m) => `${m.role}: ${m.text}`).join('\n') }, { label: 'new_message', text }],
      riskText: text,
      names: [u.display_name],
      parse: (raw) => z.object({ reply: z.string().min(1).max(1200) }).parse(JSON.parse(raw)).reply,
      textOf: (t) => t,
      fallback: () => chatRules(text),
    });
    if (out.risk) {
      await pool.query('insert into chat_messages (user_id, role, text, mode) values ($1,$2,$3,$4)', [u.id, 'help', HELP_CARD_TEXT, 'safety']);
      res.json({ help: true, text: HELP_CARD_TEXT });
      return;
    }
    await pool.query('insert into chat_messages (user_id, role, text, mode) values ($1,$2,$3,$4)', [u.id, 'assistant', out.output, out.source === 'ai' ? 'gemini' : 'rules']);
    res.json({ reply: out.output, source: out.source, notice: out.notice });
  }));

  r.delete('/chat', h(async (req, res) => {
    const u = me(req);
    await pool.query('delete from chat_messages where user_id = $1', [u.id]);
    res.json({ ok: true });
  }));

  r.get('/consents', h(async (req, res) => {
    const u = me(req);
    const ledger = await pool.query('select purpose, granted, created_at from consent_events where user_id = $1 order by id desc limit 100', [u.id]);
    res.json({ current: await currentConsents(pool, u.id), ledger: ledger.rows, version: await consentVersion(pool, u.id), ai: gateway.status() });
  }));

  r.post('/consents', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({ purpose: z.enum([...CONSENT_PURPOSES, 'AI_DISCLOSURE']), granted: z.boolean() }), req.body);
    const cur = await currentConsents(pool, u.id);
    const isAi = ['P1_journal_ai', 'P2_personalisation', 'P3_chat_ai'].includes(b.purpose);
    if (b.granted && isAi && !cur.AI_DISCLOSURE) throw new HttpError(400, 'Please read and accept the AI disclosure first.');
    await recordConsent(pool, u.id, b.purpose, b.granted);
    await audit(pool, u, `consent.${b.granted ? 'grant' : 'withdraw'}`, 'purpose', b.purpose);
    res.json({ current: await currentConsents(pool, u.id) });
  }));

  // Turn every AI purpose off at once (N05).
  r.post('/consents/ai-off', h(async (req, res) => {
    const u = me(req);
    for (const p of ['P1_journal_ai', 'P2_personalisation', 'P3_chat_ai'] as const) await recordConsent(pool, u.id, p, false);
    await audit(pool, u, 'consent.ai_off', 'purpose', 'all_ai');
    res.json({ current: await currentConsents(pool, u.id) });
  }));

  return r;
}
