// Export (JSON + PDF) and account deletion with all derived data (N04).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import type { Pool } from '../db/pool.js';
import { tx } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { me, requireRole } from '../authz.js';
import { audit } from '../audit.js';

export const BACKUP_DISCLOSURE =
  'Deletion is immediate in the live database. Copies inside database backups made before deletion remain until those backups are rotated out or deleted by the operator.';

async function collect(pool: Pool, userId: string) {
  const q = async (sql: string) => (await pool.query(sql, [userId])).rows;
  const [account] = await q('select id, email, role, display_name, goals, created_at from users where id = $1');
  return {
    exported_at: new Date().toISOString(),
    notice: 'DEMO export. Synthetic service; not a real health record.',
    account,
    consent_ledger: await q('select purpose, granted, created_at from consent_events where user_id = $1 order by id'),
    records: await q('select id, kind, rev, data, consent_version, created_at, updated_at from records where user_id = $1 order by kind, created_at'),
    reflections: await q('select record_id, summary, possible_emotion, emotion_status, corrected_emotion, suggestions, mode, created_at from reflections where user_id = $1'),
    about_me: await q(`select p.label, p.topic, p.status, p.origin, array_remove(array_agg(s.record_id), null) as sources
                         from profile_items p left join profile_item_sources s on s.profile_item_id = p.id where p.user_id = $1 group by p.id`),
    chat: await q('select role, text, mode, created_at from chat_messages where user_id = $1 order by created_at'),
    bookings: await q(`select b.id, b.status, s.starts_at, s.ends_at, u.display_name as with_name from bookings b join slots s on s.id = b.slot_id
                         join users u on u.id = case when b.user_id = $1 then b.pro_id else b.user_id end where b.user_id = $1 or b.pro_id = $1`),
    remarks_written: await q('select booking_id, visibility, body, created_at from remarks where author_id = $1'),
    remarks_shared_with_you: await q(`select r.booking_id, r.body, r.created_at from remarks r join bookings b on b.id = r.booking_id
                                        where b.user_id = $1 and r.visibility = 'pro_shared'`),
    share_packs: await q(`select id, sections, date_from, date_to, snapshot, created_at, expires_at, revoked_at,
                                 (select coalesce(json_agg(viewed_at), '[]') from share_pack_views v where v.pack_id = sp.id) as views
                            from share_packs sp where user_id = $1`),
    data_requests: await q('select type, note, status, resolution_note, created_at from data_requests where user_id = $1'),
    aquarium: await q('select state, updated_at from aquarium where user_id = $1'),
    coin_spends: await q('select item, amount, created_at from coin_spends where user_id = $1 order by id'),
    books: await q('select book_id, status, pages_read, updated_at from book_progress where user_id = $1'),
    ai_call_log: await q('select purpose, mode, outcome, latency_ms, created_at from ai_calls where user_id = $1 order by id'),
  };
}

export function accountRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('user', 'professional'));

  r.get('/export.json', h(async (req, res) => {
    const u = me(req);
    await audit(pool, u, 'account.export_json', 'user', u.id);
    res.set('Content-Disposition', 'attachment; filename="my-data.json"');
    res.set('Cache-Control', 'no-store');
    res.json(await collect(pool, u.id));
  }));

  r.get('/export.pdf', h(async (req, res) => {
    const u = me(req);
    const d = await collect(pool, u.id);
    await audit(pool, u, 'account.export_pdf', 'user', u.id);
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', 'attachment; filename="my-data.pdf"');
    res.set('Cache-Control', 'no-store');
    const doc = new PDFDocument({ margin: 48, size: 'A4', info: { Title: 'My data export (DEMO)' } });
    doc.pipe(res);
    const H = (t: string) => doc.moveDown().font('Helvetica-Bold').fontSize(14).text(t).font('Helvetica').fontSize(10);
    doc.font('Helvetica-Bold').fontSize(18).text('My data export').fontSize(10).font('Helvetica')
      .text(`DEMO: synthetic service, not a real health record. Exported ${d.exported_at}.`)
      .text(`Account: ${d.account.display_name} (${d.account.email}), role ${d.account.role}, created ${new Date(d.account.created_at).toDateString()}`);
    H('Consent history');
    for (const c of d.consent_ledger) doc.text(`${new Date(c.created_at).toISOString().slice(0, 16)}  ${c.purpose}: ${c.granted ? 'granted' : 'withdrawn'}`);
    H('Check-ins');
    for (const r of d.records.filter((x) => x.kind === 'checkin')) {
      const c = r.data;
      doc.text(`${c.day}  mood ${c.mood}, energy ${c.energy}, stress ${c.stress}, anxiety ${c.anxiety}, motivation ${c.motivation}${c.sleep ? `, sleep ${c.sleep}` : ''}${c.social ? `, social ${c.social}` : ''}${c.note ? ` | ${c.note}` : ''}`);
    }
    H('Journal');
    for (const r of d.records.filter((x) => x.kind === 'journal')) {
      doc.font('Helvetica-Bold').text(`${r.data.written_at.slice(0, 10)}  ${r.data.title || '(untitled)'}`).font('Helvetica').text(r.data.body).moveDown(0.3);
    }
    H('Guided discovery');
    for (const r of d.records.filter((x) => x.kind === 'thought_record')) {
      doc.text(`${r.data.day}: situation "${r.data.situation}"; thought "${r.data.thought}"; alternative "${r.data.alternative}"`);
    }
    H('Reflections');
    for (const x of d.reflections) doc.text(`${x.summary} (possible emotion: ${x.corrected_emotion ?? x.possible_emotion ?? 'none'}, ${x.emotion_status})`);
    H('About me');
    for (const x of d.about_me) doc.text(`${x.label} [${x.status}, ${x.origin}, ${x.sources.length} source(s)]`);
    H('Chat');
    for (const x of d.chat) doc.text(`${x.role}: ${x.text}`);
    H('Sessions and share packs');
    for (const b of d.bookings) doc.text(`${new Date(b.starts_at).toISOString().slice(0, 16)} with ${b.with_name}: ${b.status}`);
    for (const p of d.share_packs) doc.text(`Share pack ${p.date_from} to ${p.date_to} (${p.sections.join(', ')}), expires ${new Date(p.expires_at).toISOString().slice(0, 10)}${p.revoked_at ? ', revoked' : ''}, viewed ${p.views.length} time(s)`);
    H('Machine-readable copy');
    doc.text('The JSON export contains every field, including record ids and the AI call log.');
    doc.end();
  }));

  r.delete('/', h(async (req, res) => {
    const u = me(req);
    const { password, confirm } = parse(z.object({ password: z.string().min(1, 'Enter your password'), confirm: z.literal('DELETE', { error: 'Type DELETE to confirm' }) }), req.body);
    const row = (await pool.query('select password_hash from users where id = $1', [u.id])).rows[0];
    if (!(await bcrypt.compare(password, row.password_hash))) throw new HttpError(403, 'Password is incorrect.', { password: ['Incorrect password'] });
    await tx(pool, async (c) => {
      await c.query(`set local app.account_deletion = 'on'`);
      // Free held/booked future slots of other professionals this user booked.
      await c.query(`update slots set status = 'open' where id in (select slot_id from bookings where user_id = $1 and status in ('requested','confirmed')) and starts_at > now()`, [u.id]);
      await c.query('delete from session where sess->>$2 = $1', [u.id, 'userId']);
      await c.query('delete from users where id = $1', [u.id]);
      await audit(c, null, 'account.delete', 'user', u.id);
    });
    await new Promise<void>((done) => req.session.destroy(() => done()));
    res.clearCookie('mh.sid');
    res.json({ ok: true, disclosure: BACKUP_DISCLOSURE });
  }));

  return r;
}
