import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Pool } from '../db/pool.js';
import { tx } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { me } from '../authz.js';
import { audit } from '../audit.js';
import { currentConsents } from '../consent.js';
import type { AiGateway } from '../ai/gateway.js';

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  // bcrypt only uses the first 72 bytes, so longer passwords are refused rather than silently truncated.
  password: z.string().min(10, 'Use at least 10 characters').refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 characters'),
  display_name: z.string().trim().min(1, 'Enter a name').max(60),
  adult: z.literal(true, { error: 'This demo is for adults aged 18 and over' }),
  role: z.enum(['user', 'professional']).default('user'),
  pro: z.object({
    role_type: z.enum(['psychiatrist', 'clinical_psychologist', 'counsellor']),
    registration_no: z.string().trim().min(3, 'Enter a registration number').max(40),
    bio: z.string().trim().max(600).default(''),
  }).optional(),
});

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export const REGISTRY: Record<string, string> = { psychiatrist: 'NMC / State Medical Council', clinical_psychologist: 'RCI', counsellor: 'Varies (no single registry)' };

export function authRoutes(pool: Pool, gateway: AiGateway, opts: { loginLimit: number }) {
  const r = Router();
  // Brute-force protection per account: only failed attempts count, keyed by email, so several people sharing
  // one laptop (one IP) can still sign in. A looser per-IP ceiling limits spraying across many accounts.
  const message = { error: 'Too many failed attempts. Please wait 15 minutes and try again.' };
  const perAccount = rateLimit({
    windowMs: 15 * 60_000, limit: opts.loginLimit, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false, message,
    keyGenerator: (req) => `acct:${String(req.body?.email ?? '').trim().toLowerCase()}`,
  });
  const perIp = rateLimit({ windowMs: 15 * 60_000, limit: opts.loginLimit * 25, skipSuccessfulRequests: true, standardHeaders: false, legacyHeaders: false, message });
  const limiter = [perIp, perAccount];

  r.post('/register', limiter, h(async (req, res) => {
    const b = parse(registerSchema, req.body);
    if (b.role === 'professional' && !b.pro) throw new HttpError(400, 'Professional details are required.', { pro: ['Required'] });
    const hash = await bcrypt.hash(b.password, 12);
    const user = await tx(pool, async (c) => {
      const exists = await c.query('select 1 from users where email = $1', [b.email]);
      if (exists.rows.length) throw new HttpError(409, 'An account with this email already exists.', { email: ['Already registered'] });
      const { rows } = await c.query(
        'insert into users (email, password_hash, role, display_name, local_key) values ($1,$2,$3,$4,$5) returning id, role',
        [b.email, hash, b.role, b.display_name, randomBytes(32).toString('base64')],
      );
      if (b.role === 'professional' && b.pro) {
        await c.query('insert into professional_profiles (user_id, role_type, registry, registration_no, bio) values ($1,$2,$3,$4,$5)',
          [rows[0].id, b.pro.role_type, REGISTRY[b.pro.role_type], b.pro.registration_no, b.pro.bio]);
      }
      await audit(c, rows[0], 'account.register', 'user', rows[0].id);
      return rows[0];
    });
    await new Promise<void>((ok, fail) => req.session.regenerate((e) => (e ? fail(e) : ok())));
    req.session.userId = user.id;
    req.session.role = user.role;
    res.status(201).json({ ok: true });
  }));

  r.post('/login', limiter, h(async (req, res) => {
    const b = parse(z.object({ email: z.string().trim().toLowerCase().min(1, 'Enter your email'), password: z.string().min(1, 'Enter your password') }), req.body);
    const { rows } = await pool.query('select id, role, password_hash from users where email = $1', [b.email]);
    // Compare against a dummy hash when the user is unknown, so timing does not reveal which emails exist.
    const ok = await bcrypt.compare(b.password, rows[0]?.password_hash ?? DUMMY_HASH);
    if (!rows[0] || !ok) throw new HttpError(401, 'Email or password is incorrect.');
    await new Promise<void>((done, fail) => req.session.regenerate((e) => (e ? fail(e) : done())));
    req.session.userId = rows[0].id;
    req.session.role = rows[0].role;
    await audit(pool, rows[0], 'auth.login', 'user', rows[0].id);
    res.json({ ok: true });
  }));

  r.post('/logout', h(async (req, res) => {
    await new Promise<void>((done) => req.session.destroy(() => done()));
    res.clearCookie('mh.sid');
    res.json({ ok: true });
  }));

  r.get('/me', h(async (req, res) => {
    const u = me(req);
    const { rows } = await pool.query('select id, email, role, display_name, local_key, goals, is_synthetic from users where id = $1', [u.id]);
    let pro = null;
    if (u.role === 'professional') {
      pro = (await pool.query('select role_type, registry, registration_no, bio, languages, verification_status from professional_profiles where user_id = $1', [u.id])).rows[0] ?? null;
    }
    res.json({ user: rows[0], consents: await currentConsents(pool, u.id), ai: gateway.status(), pro });
  }));

  return r;
}
