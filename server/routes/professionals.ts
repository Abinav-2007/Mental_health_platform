// Professional services (F06, F07, F08, N12): booking, share packs, remarks; user side and professional side.
import { Router } from 'express';
import { z } from 'zod';
import type { Pool, Db } from '../db/pool.js';
import { tx } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { bookingFor, me, packReadableBy, requireRole } from '../authz.js';
import { audit } from '../audit.js';
import { consentVersion, hasConsent } from '../consent.js';
import { addDays, buildWeeklyReport } from '../../shared/wording.js';
import { day } from '../../shared/schemas.js';
import { checkins } from './wellbeing.js';
import { REGISTRY } from './auth.js';

const uuid = z.string().uuid();
const SECTIONS = ['checkins', 'weekly_report', 'journal', 'thought_records', 'remarks'] as const;
export const DEFAULT_PACK_DAYS_AFTER_SESSION = 7; // [unv default] Plan v1 F07

async function slotsFree(db: Db, slotId: string) {
  await db.query(`update slots set status = 'open' where id = $1 and starts_at > now()`, [slotId]);
}

export function userProRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('user'));

  r.get('/pros', h(async (_req, res) => {
    const { rows } = await pool.query(
      `select u.id, u.display_name, u.is_synthetic, p.role_type, p.registry, p.registration_no, p.bio, p.languages,
              (select json_agg(json_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
                 from slots s where s.pro_id = u.id and s.status = 'open' and s.starts_at > now()) as slots
         from users u join professional_profiles p on p.user_id = u.id
        where p.verification_status = 'verified' order by u.display_name`);
    res.json({ pros: rows.map((x) => ({ ...x, slots: x.slots ?? [] })) });
  }));

  r.post('/bookings', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({ slot_id: uuid, repeat_of: uuid.optional() }), req.body);
    const booking = await tx(pool, async (c) => {
      const slot = (await c.query(
        `select s.* from slots s join professional_profiles p on p.user_id = s.pro_id
          where s.id = $1 and p.verification_status = 'verified' for update of s`, [b.slot_id])).rows[0];
      if (!slot) throw new HttpError(404, 'That slot is not available.');
      if (slot.status !== 'open' || new Date(slot.starts_at) <= new Date()) throw new HttpError(409, 'Sorry, that slot was just taken. Please pick another.');
      let series = crypto.randomUUID();
      if (b.repeat_of) {
        const prev = (await c.query('select series_id, pro_id from bookings where id = $1 and user_id = $2', [b.repeat_of, u.id])).rows[0];
        if (!prev || prev.pro_id !== slot.pro_id) throw new HttpError(400, 'A repeat booking must be with the same professional.');
        series = prev.series_id;
      }
      await c.query(`update slots set status = 'held' where id = $1`, [slot.id]);
      const { rows } = await c.query('insert into bookings (user_id, pro_id, slot_id, series_id) values ($1,$2,$3,$4) returning *', [u.id, slot.pro_id, slot.id, series]);
      await audit(c, u, 'booking.request', 'booking', rows[0].id);
      return rows[0];
    });
    res.status(201).json({ booking });
  }));

  r.get('/bookings', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query(
      `select b.id, b.status, b.series_id, b.pro_id, b.created_at, s.starts_at, s.ends_at, pu.display_name as pro_name, p.role_type,
              (select coalesce(json_agg(json_build_object('id', r.id, 'body', r.body, 'visibility', r.visibility, 'created_at', r.created_at) order by r.created_at), '[]')
                 from remarks r where r.booking_id = b.id and (r.visibility = 'pro_shared' or (r.visibility = 'user_private' and r.author_id = $1))) as remarks
         from bookings b join slots s on s.id = b.slot_id join users pu on pu.id = b.pro_id join professional_profiles p on p.user_id = b.pro_id
        where b.user_id = $1 order by s.starts_at desc`, [u.id]);
    res.json({ bookings: rows });
  }));

  r.post('/bookings/:id/cancel', h(async (req, res) => {
    const u = me(req);
    await tx(pool, async (c) => {
      const b = await bookingFor(c, parse(uuid, req.params.id), u);
      if (!['requested', 'confirmed'].includes(b.status)) throw new HttpError(409, 'This session can no longer be cancelled.');
      await c.query(`update bookings set status = 'cancelled_by_user', updated_at = now() where id = $1`, [b.id]);
      await slotsFree(c, b.slot_id);
      await audit(c, u, 'booking.cancel_by_user', 'booking', b.id);
    });
    res.json({ ok: true });
  }));

  r.post('/bookings/:id/remarks', h(async (req, res) => {
    const u = me(req);
    const b = await bookingFor(pool, parse(uuid, req.params.id), u);
    const { body } = parse(z.object({ body: z.string().trim().min(1, 'Write a remark').max(2000) }), req.body);
    await pool.query(`insert into remarks (booking_id, author_id, visibility, body) values ($1,$2,'user_private',$3)`, [b.id, u.id, body]);
    res.status(201).json({ ok: true });
  }));

  r.get('/share-packs', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query(
      `select sp.id, sp.booking_id, sp.sections, sp.date_from, sp.date_to, sp.created_at, sp.expires_at, sp.revoked_at, sp.reshared_from,
              pu.display_name as pro_name, sp.pro_id,
              (select coalesce(json_agg(v.viewed_at order by v.viewed_at desc), '[]') from share_pack_views v where v.pack_id = sp.id) as views
         from share_packs sp join users pu on pu.id = sp.pro_id where sp.user_id = $1 order by sp.created_at desc`, [u.id]);
    res.json({ packs: rows });
  }));

  r.get('/share-packs/:id', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query('select * from share_packs where id = $1 and user_id = $2', [parse(uuid, req.params.id), u.id]);
    if (!rows[0]) throw new HttpError(404, 'Share pack not found.');
    res.json({ pack: rows[0] });
  }));

  // Build a frozen snapshot. The professional never gets live access.
  r.post('/share-packs', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({
      booking_id: uuid,
      date_from: day,
      date_to: day,
      sections: z.array(z.enum(SECTIONS)).min(1, 'Choose at least one section'),
      journal_ids: z.array(uuid).max(50).default([]),
      expires_days_after_session: z.number().int().min(1).max(30).default(DEFAULT_PACK_DAYS_AFTER_SESSION),
    }), req.body);
    if (b.date_from > b.date_to) throw new HttpError(400, 'The start date must be before the end date.', { date_from: ['Must be before end date'] });
    if (addDays(b.date_from, 90) < b.date_to) throw new HttpError(400, 'Share at most 90 days.', { date_to: ['At most 90 days'] });
    if (!(await hasConsent(pool, u.id, 'P4_sharing'))) throw new HttpError(403, 'Turn on "Sharing with professionals" in the consent centre first.');
    const pack = await tx(pool, async (c) => {
      const bk = await bookingFor(c, b.booking_id, u);
      if (!['requested', 'confirmed', 'completed'].includes(bk.status)) throw new HttpError(409, 'You can only share with an active or completed session.');
      const slot = (await c.query('select ends_at from slots where id = $1', [bk.slot_id])).rows[0];
      const snapshot: Record<string, unknown> = {};
      const sources: string[] = [];
      if (b.sections.includes('checkins') || b.sections.includes('weekly_report')) {
        const cs = await checkins(c, u.id, b.date_from, b.date_to);
        if (b.sections.includes('checkins')) {
          snapshot.checkins = cs.map(({ day, mood, energy, stress, anxiety, motivation, sleep, social }) => ({ day, mood, energy, stress, anxiety, motivation, sleep, social }));
          sources.push(...cs.map((x) => x.id as string));
        }
        if (b.sections.includes('weekly_report')) {
          const prev = await checkins(c, u.id, addDays(b.date_to, -13), addDays(b.date_to, -7));
          snapshot.weekly_report = buildWeeklyReport(cs.filter((x) => x.day >= addDays(b.date_to, -6)), prev, b.date_to);
        }
      }
      if (b.sections.includes('journal')) {
        if (!b.journal_ids.length) throw new HttpError(400, 'Pick the journal entries to include, or untick Journal.', { journal_ids: ['Pick at least one entry'] });
        const { rows } = await c.query(`select id, data from records where user_id = $1 and kind = 'journal' and id = any($2)`, [u.id, b.journal_ids]);
        if (rows.length !== b.journal_ids.length) throw new HttpError(400, 'Some chosen entries were not found (are they synced?).');
        snapshot.journal = rows.map((x) => ({ title: x.data.title, body: x.data.body, written_at: x.data.written_at }));
        sources.push(...rows.map((x) => x.id));
      }
      if (b.sections.includes('thought_records')) {
        const { rows } = await c.query(`select id, data from records where user_id = $1 and kind = 'thought_record' and data->>'day' between $2 and $3`, [u.id, b.date_from, b.date_to]);
        snapshot.thought_records = rows.map((x) => x.data);
        sources.push(...rows.map((x) => x.id));
      }
      if (b.sections.includes('remarks')) {
        const { rows } = await c.query(`select body, created_at from remarks where booking_id = $1 and author_id = $2 and visibility = 'user_private' order by created_at`, [bk.id, u.id]);
        snapshot.remarks = rows;
      }
      const base = Math.max(new Date(slot.ends_at).getTime(), Date.now());
      const expires = new Date(base + b.expires_days_after_session * 86400_000);
      const { rows } = await c.query(
        `insert into share_packs (user_id, pro_id, booking_id, sections, date_from, date_to, snapshot, source_record_ids, consent_version, expires_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id, expires_at`,
        [u.id, bk.pro_id, bk.id, b.sections, b.date_from, b.date_to, snapshot, sources, await consentVersion(c, u.id), expires]);
      await audit(c, u, 'share_pack.create', 'share_pack', rows[0].id);
      return rows[0];
    });
    res.status(201).json({ pack });
  }));

  r.post('/share-packs/:id/revoke', h(async (req, res) => {
    const u = me(req);
    const { rowCount } = await pool.query('update share_packs set revoked_at = now() where id = $1 and user_id = $2 and revoked_at is null', [parse(uuid, req.params.id), u.id]);
    if (!rowCount) throw new HttpError(404, 'Share pack not found or already revoked.');
    await audit(pool, u, 'share_pack.revoke', 'share_pack', req.params.id as string);
    res.json({ ok: true });
  }));

  // Continuity: re-share an earlier snapshot with the same professional for a new session.
  r.post('/share-packs/:id/reshare', h(async (req, res) => {
    const u = me(req);
    const { booking_id } = parse(z.object({ booking_id: uuid }), req.body);
    if (!(await hasConsent(pool, u.id, 'P4_sharing'))) throw new HttpError(403, 'Turn on "Sharing with professionals" in the consent centre first.');
    const pack = await tx(pool, async (c) => {
      const old = (await c.query('select * from share_packs where id = $1 and user_id = $2', [parse(uuid, req.params.id), u.id])).rows[0];
      if (!old) throw new HttpError(404, 'Share pack not found.');
      const bk = await bookingFor(c, booking_id, u);
      if (bk.pro_id !== old.pro_id) throw new HttpError(400, 'You can only re-share with the same professional.');
      if (!['requested', 'confirmed'].includes(bk.status)) throw new HttpError(409, 'Pick an upcoming session.');
      const slot = (await c.query('select ends_at from slots where id = $1', [bk.slot_id])).rows[0];
      const expires = new Date(Math.max(new Date(slot.ends_at).getTime(), Date.now()) + DEFAULT_PACK_DAYS_AFTER_SESSION * 86400_000);
      const { rows } = await c.query(
        `insert into share_packs (user_id, pro_id, booking_id, sections, date_from, date_to, snapshot, source_record_ids, consent_version, expires_at, reshared_from)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id, expires_at`,
        [u.id, old.pro_id, bk.id, old.sections, old.date_from, old.date_to, old.snapshot, old.source_record_ids, await consentVersion(c, u.id), expires, old.id]);
      await audit(c, u, 'share_pack.reshare', 'share_pack', rows[0].id);
      return rows[0];
    });
    res.status(201).json({ pack });
  }));

  return r;
}

const STATUS_FLOW: Record<string, string[]> = {
  requested: ['confirmed', 'declined'],
  confirmed: ['cancelled_by_pro', 'no_show', 'completed'],
};

export function proRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('professional'));

  r.get('/profile', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query('select role_type, registry, registration_no, bio, languages, verification_status, decision_note from professional_profiles where user_id = $1', [u.id]);
    res.json({ profile: rows[0] ?? null });
  }));

  r.put('/profile', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({
      bio: z.string().trim().max(600),
      languages: z.string().trim().min(1, 'List at least one language').max(120),
      role_type: z.enum(['psychiatrist', 'clinical_psychologist', 'counsellor']),
      registration_no: z.string().trim().min(3, 'Enter a registration number').max(40),
    }), req.body);
    const cur = (await pool.query('select role_type, registration_no from professional_profiles where user_id = $1', [u.id])).rows[0];
    if (!cur) throw new HttpError(404, 'Profile not found.');
    // Changing credentials sends the profile back for verification.
    const reverify = cur.role_type !== b.role_type || cur.registration_no !== b.registration_no;
    await pool.query(
      `update professional_profiles set bio = $2, languages = $3, role_type = $4, registry = $5, registration_no = $6,
              verification_status = case when $7 then 'pending' else verification_status end where user_id = $1`,
      [u.id, b.bio, b.languages, b.role_type, REGISTRY[b.role_type], b.registration_no, reverify]);
    if (reverify) await audit(pool, u, 'pro.credentials_changed', 'user', u.id);
    res.json({ ok: true, reverify });
  }));

  r.get('/slots', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query(`select id, starts_at, ends_at, status from slots where pro_id = $1 and ends_at > now() - interval '1 day' order by starts_at`, [u.id]);
    res.json({ slots: rows });
  }));

  r.post('/slots', h(async (req, res) => {
    const u = me(req);
    const b = parse(z.object({ starts_at: z.string().datetime({ offset: true }), duration_min: z.number().int().min(15).max(180) }), req.body);
    const start = new Date(b.starts_at);
    if (start <= new Date()) throw new HttpError(400, 'Pick a time in the future.', { starts_at: ['Must be in the future'] });
    const end = new Date(start.getTime() + b.duration_min * 60_000);
    const overlap = await pool.query('select 1 from slots where pro_id = $1 and starts_at < $3 and ends_at > $2', [u.id, start, end]);
    if (overlap.rows.length) throw new HttpError(409, 'This overlaps another slot.', { starts_at: ['Overlaps another slot'] });
    const { rows } = await pool.query('insert into slots (pro_id, starts_at, ends_at) values ($1,$2,$3) returning id', [u.id, start, end]);
    res.status(201).json({ id: rows[0].id });
  }));

  r.delete('/slots/:id', h(async (req, res) => {
    const u = me(req);
    const { rowCount } = await pool.query(`delete from slots where id = $1 and pro_id = $2 and status = 'open'`, [parse(uuid, req.params.id), u.id]);
    if (!rowCount) throw new HttpError(409, 'Only open slots can be removed.');
    res.json({ ok: true });
  }));

  r.get('/bookings', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query(
      `select b.id, b.status, b.series_id, b.created_at, s.starts_at, s.ends_at, cu.display_name as client_name,
              (select count(*)::int from share_packs sp where sp.booking_id = b.id and sp.revoked_at is null and sp.expires_at > now()) as active_packs
         from bookings b join slots s on s.id = b.slot_id join users cu on cu.id = b.user_id
        where b.pro_id = $1 order by s.starts_at desc`, [u.id]);
    res.json({ bookings: rows });
  }));

  r.post('/bookings/:id/status', h(async (req, res) => {
    const u = me(req);
    const { status } = parse(z.object({ status: z.enum(['confirmed', 'declined', 'cancelled_by_pro', 'no_show', 'completed']) }), req.body);
    await tx(pool, async (c) => {
      const b = await bookingFor(c, parse(uuid, req.params.id), u);
      if (!(STATUS_FLOW[b.status] ?? []).includes(status)) throw new HttpError(409, `A ${b.status.replace(/_/g, ' ')} session cannot become ${status.replace(/_/g, ' ')}.`);
      if (status === 'confirmed') {
        const v = (await c.query('select verification_status from professional_profiles where user_id = $1', [u.id])).rows[0];
        if (v?.verification_status !== 'verified') throw new HttpError(403, 'Your profile must be verified before confirming sessions.');
      }
      await c.query('update bookings set status = $2, updated_at = now() where id = $1', [b.id, status]);
      if (status === 'confirmed') await c.query(`update slots set status = 'booked' where id = $1`, [b.slot_id]);
      if (status === 'declined' || status === 'cancelled_by_pro') await slotsFree(c, b.slot_id);
      await audit(c, u, `booking.${status}`, 'booking', b.id);
    });
    res.json({ ok: true });
  }));

  // Professional sees only their own remarks: shared ones and private notes. Never the user's private remarks.
  r.get('/bookings/:id/remarks', h(async (req, res) => {
    const u = me(req);
    const b = await bookingFor(pool, parse(uuid, req.params.id), u);
    const { rows } = await pool.query(`select id, body, visibility, created_at from remarks where booking_id = $1 and author_id = $2 order by created_at`, [b.id, u.id]);
    res.json({ remarks: rows });
  }));

  r.post('/bookings/:id/remarks', h(async (req, res) => {
    const u = me(req);
    const b = await bookingFor(pool, parse(uuid, req.params.id), u);
    const v = parse(z.object({ body: z.string().trim().min(1, 'Write a remark').max(4000), visibility: z.enum(['pro_shared', 'pro_private']) }), req.body);
    await pool.query('insert into remarks (booking_id, author_id, visibility, body) values ($1,$2,$3,$4)', [b.id, u.id, v.visibility, v.body]);
    res.status(201).json({ ok: true });
  }));

  r.get('/share-packs', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query(
      `select sp.id, sp.user_id, sp.booking_id, sp.sections, sp.date_from, sp.date_to, sp.created_at, sp.expires_at, sp.revoked_at, cu.display_name as client_name,
              (sp.revoked_at is null and sp.expires_at > now()) as active
         from share_packs sp join users cu on cu.id = sp.user_id where sp.pro_id = $1 order by sp.created_at desc`, [u.id]);
    // Sharing consent can be withdrawn at any time; reflect it in the list without exposing content.
    for (const p of rows) if (p.active) p.active = await hasConsent(pool, p.user_id, 'P4_sharing');
    res.json({ packs: rows.map(({ user_id: _, ...p }) => p) });
  }));

  r.get('/share-packs/:id', h(async (req, res) => {
    const u = me(req);
    const p = await packReadableBy(pool, parse(uuid, req.params.id), u.id);
    await pool.query('insert into share_pack_views (pack_id, viewer_id) values ($1,$2)', [p.id, u.id]);
    await audit(pool, u, 'share_pack.view', 'share_pack', p.id);
    res.set('Cache-Control', 'no-store');
    const client = (await pool.query('select display_name from users where id = $1', [p.user_id])).rows[0];
    res.json({ pack: { id: p.id, client_name: client.display_name, sections: p.sections, date_from: p.date_from, date_to: p.date_to, snapshot: p.snapshot, expires_at: p.expires_at, created_at: p.created_at } });
  }));

  return r;
}
