import express from 'express';
import session from 'express-session';
import connectPg from 'connect-pg-simple';
import helmet from 'helmet';
import path from 'node:path';
import { existsSync } from 'node:fs';
import type { Pool } from './db/pool.js';
import type { Config } from './config.js';
import { errorHandler, HttpError } from './http.js';
import { AiGateway, type Provider } from './ai/gateway.js';
import { makeProvider } from './ai/providers.js';
import { authRoutes } from './routes/auth.js';
import { syncRoutes } from './routes/sync.js';
import { wellbeingRoutes } from './routes/wellbeing.js';
import { journalRoutes } from './routes/journal.js';
import { proRoutes, userProRoutes } from './routes/professionals.js';
import { adminRoutes, dataRequestRoutes, publicRoutes } from './routes/admin.js';
import { accountRoutes } from './routes/account.js';
import { rewardRoutes } from './routes/rewards.js';

export interface AppOptions { provider?: Provider | null; webDir?: string; staffDir?: string; loginLimit?: number }

export function createApp(pool: Pool, cfg: Config, opts: AppOptions = {}) {
  const provider = opts.provider !== undefined ? opts.provider : makeProvider(cfg);
  const gateway = new AiGateway(pool, cfg, provider);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', cfg.trustProxy || false);
  const csp = {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"], workerSrc: ["'self'"], manifestSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
    upgradeInsecureRequests: null,
  };
  app.use(helmet({
    contentSecurityPolicy: { directives: csp },
    strictTransportSecurity: cfg.secureCookies,
  }));
  app.use(express.json({ limit: '1mb' }));

  const PgStore = connectPg(session);
  app.use(session({
    name: 'mh.sid',
    store: new PgStore({ pool, tableName: 'session', createTableIfMissing: false, pruneSessionInterval: 60 * 15 }),
    secret: cfg.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'strict', secure: cfg.secureCookies, maxAge: 7 * 86400_000 },
  }));

  // CSRF defence in depth on top of SameSite=strict: state-changing API calls must carry a custom header.
  app.use('/api', (req, _res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('x-mh-client') !== '1') return next(new HttpError(403, 'Missing client header.'));
    next();
  });

  app.use('/api', async (req, _res, next) => {
    try {
      if (req.session.userId) {
        const { rows } = await pool.query(
          `update users set last_active_at = now() where id = $1 returning id, role, display_name, email`, [req.session.userId]);
        if (rows[0]) req.user = rows[0];
      }
      next();
    } catch (e) { next(e); }
  });

  app.get('/api/health', async (_req, res) => {
    await pool.query('select 1');
    res.json({ ok: true, ai: gateway.status() });
  });
  app.use('/api/auth', authRoutes(pool, gateway, { loginLimit: opts.loginLimit ?? 20 }));
  app.use('/api/sync', syncRoutes(pool));
  app.use('/api/public', publicRoutes(pool));
  app.use('/api/data-requests', dataRequestRoutes(pool));
  app.use('/api/account', accountRoutes(pool));
  app.use('/api/pro', proRoutes(pool));
  app.use('/api/admin', adminRoutes(pool));
  app.use('/api', userProRoutes(pool));
  app.use('/api', wellbeingRoutes(pool, gateway));
  app.use('/api', journalRoutes(pool, gateway));
  app.use('/api', rewardRoutes(pool));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')));

  // Both web apps are Flutter. Its engine needs WebAssembly and inline styles; sounds play from data: URLs.
  // File names are not hashed, so nothing is cached without checking with the server first.
  const flutterCsp = helmet.contentSecurityPolicy({ directives: {
    ...csp, scriptSrc: ["'self'", "'wasm-unsafe-eval'"], styleSrc: ["'self'", "'unsafe-inline'"], mediaSrc: ["'self'", 'data:'],
  } });
  const noCache = { setHeaders: (res: express.Response) => { res.set('Cache-Control', 'no-cache'); } };

  // Professionals and admins.
  const staffDir = opts.staffDir;
  if (staffDir && existsSync(staffDir)) {
    app.use('/staff', flutterCsp, express.static(staffDir, noCache), (_req, res) => { res.status(404).end(); });
  }

  // People using Mindful for themselves; the same app as on Android. Any other path opens the app.
  const webDir = opts.webDir;
  if (webDir && existsSync(webDir)) {
    app.use(flutterCsp, express.static(webDir, noCache));
    app.get(/^\/(?!api\/|staff\/).*/, (_req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(webDir, 'index.html')); });
  }
  app.use(errorHandler);
  return { app, gateway };
}
