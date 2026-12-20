// Admin dashboard API (§1.5). The admin never receives user content: no route here selects
// journal, check-in, chat, remark or share-pack bodies (enforced by tests/integration/admin.test.ts).
import { Router } from 'express';
import { z } from 'zod';
import type { Pool } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { me, requireRole } from '../authz.js';
import { audit } from '../audit.js';
import { TOPICS } from '../ai/rules.js';

const uuid = z.string().uuid();

export const contentSchemas = {
  quote: z.object({ text: z.string().trim().min(3).max(300), tone: z.enum(['cheerful', 'gentle']), source: z.string().trim().max(80).default('App library') }),
  exercise: z.object({
    title: z.string().trim().min(3).max(80),
    text: z.string().trim().min(10).max(500),
    kind: z.enum(['prompt', 'task']),
    goals: z.array(z.string()).max(8).default([]),
    time: z.enum(['any', 'morning', 'afternoon', 'evening']).default('any'),
    intensity: z.enum(['gentle', 'normal']).default('normal'),
  }),
  question: z.object({ text: z.string().trim().min(5).max(160), topic: z.string().refine((t) => t in TOPICS || ['mood', 'stress', 'focus'].includes(t), 'Unknown topic'), sensitive: z.boolean().default(false) }),
  sound: z.object({
    title: z.string().trim().min(2).max(60),
    generator: z.enum(['white', 'pink', 'brown', 'waves', 'hum']),
    licence: z.string().trim().min(2).max(60),
    licence_note: z.string().trim().min(5).max(300),
  }),
} as const;
type ContentType = keyof typeof contentSchemas;

export const eventSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(3).max(1000),
  category: z.enum(['cultural', 'religious', 'anti_narcotics', 'mental_health', 'community', 'wellness']),
  city: z.string().trim().min(2).max(60),
  venue: z.string().trim().min(2).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
  source_url: z.string().url('Enter the source link').max(300).refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) link'),
  last_verified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expires_at: z.string().datetime({ offset: true }),
  sensitive: z.boolean().default(false),
}).refine((e) => e.ends_at > e.starts_at, { message: 'End must be after start', path: ['ends_at'] });

export function publicRoutes(pool: Pool) {
  const r = Router();
  // Location never reaches the server: the full active list is returned and filtered on the device (F05).
  r.get('/events', h(async (_req, res) => {
    const { rows } = await pool.query(
      `select id, title, description, category, city, venue, lat, lng, starts_at, ends_at, source_url, last_verified, expires_at, sensitive
         from events where expires_at > now() order by starts_at`);
    res.json({ events: rows });
  }));
  return r;
}

export function dataRequestRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('user', 'professional'));
  r.get('/', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query('select id, type, note, status, resolution_note, created_at, resolved_at from data_requests where user_id = $1 order by created_at desc', [u.id]);
    res.json({ requests: rows });
  }));
  r.post('/', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({ type: z.enum(['access', 'correction', 'deletion', 'grievance']), note: z.string().trim().max(1000).default('') }), req.body);
    const { rows } = await pool.query('insert into data_requests (user_id, type, note) values ($1,$2,$3) returning id', [u.id, b.type, b.note]);
    await audit(pool, u, 'data_request.create', 'data_request', rows[0].id);
    res.status(201).json({ id: rows[0].id });
  }));
  return r;
}

export function adminRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('admin'));

  r.get('/pros', h(async (_req, res) => {
    const { rows } = await pool.query(
      `select u.id, u.display_name, u.email, u.is_synthetic, p.role_type, p.registry, p.registration_no, p.bio, p.verification_status,
              p.evidence_note, p.decision_note, p.decided_at
         from users u join professional_profiles p on p.user_id = u.id order by p.verification_status desc, u.display_name`);
    res.json({ pros: rows });
  }));

  r.post('/pros/:id/decision', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({
      status: z.enum(['verified', 'rejected']),
      evidence_note: z.string().trim().min(5, 'Record the evidence you checked').max(600),
      decision_note: z.string().trim().max(600).default(''),
    }), req.body);
    const id = parse(uuid, req.params.id);
    const { rowCount } = await pool.query(
      `update professional_profiles set verification_status = $2, evidence_note = $3, decision_note = $4, decided_by = $5, decided_at = now() where user_id = $1`,
      [id, b.status, b.evidence_note, b.decision_note, u.id]);
    if (!rowCount) throw new HttpError(404, 'Professional not found.');
    await audit(pool, u, `pro.${b.status}`, 'user', id);
    res.json({ ok: true });
  }));

  r.get('/content', h(async (req, res) => {
    const type = parse(z.enum(['quote', 'exercise', 'question', 'sound']), req.query.type);
    const { rows } = await pool.query('select id, type, body, active, updated_at from content_items where type = $1 order by updated_at desc', [type]);
    res.json({ items: rows, topics: Object.keys(TOPICS).concat(['mood', 'stress', 'focus']) });
  }));

  r.post('/content', h(async (req, res) => {
    const u = me(req);
    const { type, body } = parse(z.object({ type: z.enum(['quote', 'exercise', 'question', 'sound']), body: z.unknown() }), req.body);
    const valid = parse(contentSchemas[type as ContentType], body);
    const { rows } = await pool.query('insert into content_items (type, body) values ($1,$2) returning id', [type, valid]);
    await audit(pool, u, 'content.create', type, rows[0].id);
    res.status(201).json({ id: rows[0].id });
  }));

  r.put('/content/:id', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const cur = (await pool.query('select type from content_items where id = $1', [id])).rows[0];
    if (!cur) throw new HttpError(404, 'Item not found.');
    const b = parse(z.object({ body: z.unknown(), active: z.boolean() }), req.body);
    const valid = parse(contentSchemas[cur.type as ContentType], b.body);
    await pool.query('update content_items set body = $2, active = $3, updated_at = now() where id = $1', [id, valid, b.active]);
    await audit(pool, u, 'content.update', cur.type, id);
    res.json({ ok: true });
  }));

  r.get('/events', h(async (_req, res) => {
    const { rows } = await pool.query('select *, (expires_at <= now()) as expired from events order by starts_at desc');
    res.json({ events: rows });
  }));

  r.post('/events', h(async (req, res) => {
    const u = me(req);
    const e = parse(eventSchema, req.body);
    const { rows } = await pool.query(
      `insert into events (title, description, category, city, venue, lat, lng, starts_at, ends_at, source_url, last_verified, expires_at, sensitive)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [e.title, e.description, e.category, e.city, e.venue, e.lat, e.lng, e.starts_at, e.ends_at, e.source_url, e.last_verified, e.expires_at, e.sensitive]);
    await audit(pool, u, 'event.create', 'event', rows[0].id);
    res.status(201).json({ id: rows[0].id });
  }));

  r.put('/events/:id', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const e = parse(eventSchema, req.body);
    const { rowCount } = await pool.query(
      `update events set title=$2, description=$3, category=$4, city=$5, venue=$6, lat=$7, lng=$8, starts_at=$9, ends_at=$10,
              source_url=$11, last_verified=$12, expires_at=$13, sensitive=$14 where id = $1`,
      [id, e.title, e.description, e.category, e.city, e.venue, e.lat, e.lng, e.starts_at, e.ends_at, e.source_url, e.last_verified, e.expires_at, e.sensitive]);
    if (!rowCount) throw new HttpError(404, 'Event not found.');
    await audit(pool, u, 'event.update', 'event', id);
    res.json({ ok: true });
  }));

  r.post('/events/:id/expire', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const { rowCount } = await pool.query('update events set expires_at = now() where id = $1', [id]);
    if (!rowCount) throw new HttpError(404, 'Event not found.');
    await audit(pool, u, 'event.expire', 'event', id);
    res.json({ ok: true });
  }));

  // Aggregate, content-free metrics only.
  r.get('/metrics', h(async (_req, res) => {
    const q = async (sql: string) => (await pool.query(sql)).rows;
    const [users] = await q(`select count(*) filter (where role = 'user')::int as users, count(*) filter (where role = 'professional')::int as professionals,
                                    count(*) filter (where role = 'user' and last_active_at > now() - interval '7 days')::int as weekly_active from users`);
    const [ci] = await q(`select count(*)::int as checkins_7d, count(distinct user_id)::int as checkin_users_7d from records
                           where kind = 'checkin' and (data->>'day')::date > current_date - 7`);
    const [j] = await q(`select count(*)::int as journal_entries_7d from records where kind = 'journal' and created_at > now() - interval '7 days'`);
    const ai = await q(`select outcome, count(*)::int as n from ai_calls where created_at > now() - interval '7 days' group by outcome order by n desc`);
    const bookings = await q(`select status, count(*)::int as n from bookings group by status order by status`);
    const [packs] = await q(`select count(*) filter (where revoked_at is null and expires_at > now())::int as active, count(*)::int as total from share_packs`);
    const possible = users.weekly_active * 7;
    res.json({
      ...users, ...ci, ...j,
      checkin_skip_share: possible ? Math.round((1 - ci.checkins_7d / possible) * 100) : null,
      ai_calls_7d: ai, bookings, share_packs: packs,
      note: 'Counts only. Skipped share = 1 - check-ins / (weekly active users x 7).',
    });
  }));

  r.get('/data-requests', h(async (_req, res) => {
    const { rows } = await pool.query(
      `select d.id, d.type, d.note, d.status, d.resolution_note, d.created_at, d.resolved_at, u.email, u.role
         from data_requests d join users u on u.id = d.user_id order by (d.status = 'resolved'), d.created_at`);
    res.json({ requests: rows });
  }));

  r.post('/data-requests/:id', h(async (req, res) => {
    const u = me(req);
    const id = parse(uuid, req.params.id);
    const b = parse(z.object({ status: z.enum(['open', 'in_progress', 'resolved']), resolution_note: z.string().trim().max(1000).default('') }), req.body);
    if (b.status === 'resolved' && !b.resolution_note) throw new HttpError(400, 'Describe how the request was resolved.', { resolution_note: ['Describe how the request was resolved.'] });
    const { rowCount } = await pool.query(
      `update data_requests set status = $2, resolution_note = $3, resolved_at = case when $2 = 'resolved' then now() else null end where id = $1`,
      [id, b.status, b.resolution_note || null]);
    if (!rowCount) throw new HttpError(404, 'Request not found.');
    await audit(pool, u, `data_request.${b.status}`, 'data_request', id);
    res.json({ ok: true });
  }));

  r.get('/audit', h(async (req, res) => {
    const limit = parse(z.coerce.number().int().min(1).max(500).default(200), req.query.limit);
    const { rows } = await pool.query('select id, actor_id, actor_role, action, target_type, target_id, created_at from audit_log order by id desc limit $1', [limit]);
    res.json({ entries: rows });
  }));

  return r;
}
