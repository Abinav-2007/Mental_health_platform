import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

export const parse = <T extends z.ZodType>(schema: T, value: unknown): z.infer<T> => {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, 'Please check the highlighted fields.', z.flattenError(r.error).fieldErrors);
  return r.data;
};

// Express 5 forwards rejected promises to the error handler; this only narrows types.
export const h = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown): RequestHandler =>
  async (req, res, next) => { await fn(req, res, next); };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.parse.failed') { res.status(400).json({ error: 'Invalid JSON body.' }); return; }
  if (e?.type === 'entity.too.large') { res.status(413).json({ error: 'Request too large.' }); return; }
  // Log the error code/stack only; request bodies may contain personal content.
  console.error('[error]', (err as Error)?.stack ?? err);
  res.status(500).json({ error: 'Something went wrong on our side. Your data on this device is safe; please try again.' });
}
