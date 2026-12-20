// All authorization decisions live in this one module (Plan v2 §2: RLS deferred, backlog B07).
import type { Request, Response, NextFunction } from 'express';
import type { Db } from './db/pool.js';
import { HttpError } from './http.js';
import { hasConsent } from './consent.js';

export type Role = 'user' | 'professional' | 'admin';
export interface SessionUser { id: string; role: Role; display_name: string; email: string }

declare module 'express-session' {
  interface SessionData { userId?: string; role?: Role }
}
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: SessionUser } }
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(new HttpError(401, 'Please sign in.'));
  if (!roles.includes(req.user.role)) return next(new HttpError(403, 'Not allowed for your role.'));
  next();
};

export const me = (req: Request): SessionUser => {
  if (!req.user) throw new HttpError(401, 'Please sign in.');
  return req.user;
};

// A professional may read a pack only if it is theirs, unrevoked, unexpired, and the user's sharing consent is active.
export async function packReadableBy(db: Db, packId: string, proId: string, now = new Date()) {
  const { rows } = await db.query('select * from share_packs where id = $1 and pro_id = $2', [packId, proId]);
  const p = rows[0];
  if (!p) throw new HttpError(404, 'Share pack not found.');
  if (p.revoked_at) throw new HttpError(403, 'This share pack was revoked by the user.');
  if (new Date(p.expires_at) <= now) throw new HttpError(403, 'This share pack has expired.');
  if (!(await hasConsent(db, p.user_id, 'P4_sharing'))) throw new HttpError(403, 'The user has turned off sharing.');
  return p;
}

// Professionals see a user only through a booking with that user.
export async function proHasBooking(db: Db, proId: string, userId: string): Promise<boolean> {
  const { rows } = await db.query('select 1 from bookings where pro_id = $1 and user_id = $2 limit 1', [proId, userId]);
  return rows.length > 0;
}

export async function bookingFor(db: Db, bookingId: string, actor: SessionUser) {
  const { rows } = await db.query('select * from bookings where id = $1', [bookingId]);
  const b = rows[0];
  const mine = b && ((actor.role === 'user' && b.user_id === actor.id) || (actor.role === 'professional' && b.pro_id === actor.id));
  if (!mine) throw new HttpError(404, 'Booking not found.');
  return b;
}
