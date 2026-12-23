import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createPool } from '../../server/db/pool.js';
import { loadConfig } from '../../server/config.js';
import { createApp } from '../../server/app.js';
import { TEST_DB } from './global-setup.js';

const dir = (html: string) => { const d = mkdtempSync(path.join(tmpdir(), 'mh-')); writeFileSync(path.join(d, 'index.html'), html); return d; };
const staffDir = dir('STAFF'), webDir = dir('PATIENT');
const pool = createPool(TEST_DB);
const { app } = createApp(pool, loadConfig({ DATABASE_URL: TEST_DB, SESSION_SECRET: 'integration-test-secret-integration-test' } as NodeJS.ProcessEnv), { provider: null, staffDir, webDir });
afterAll(async () => { rmSync(staffDir, { recursive: true }); rmSync(webDir, { recursive: true }); await pool.end(); });

describe('Flutter web app hosting', () => {
  it('serves the staff app with WebAssembly allowed, and never cached stale', async () => {
    const r = await request(app).get('/staff/');
    expect(r.text).toBe('STAFF');
    expect(r.headers['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(r.headers['content-security-policy']).not.toContain("'unsafe-eval'");
    expect(r.headers['cache-control']).toBe('no-cache');
  });
  it('serves the patient app at / and for any other app path, under the same policy', async () => {
    for (const p of ['/', '/journal']) {
      const r = await request(app).get(p);
      expect(r.text).toBe('PATIENT');
      expect(r.headers['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
      expect(r.headers['content-security-policy']).toContain("media-src 'self' data:");
      expect(r.headers['cache-control']).toBe('no-cache');
    }
  });
  it('keeps the strict policy on the API', async () => {
    const csp = (await request(app).get('/api/health')).headers['content-security-policy'];
    expect(csp).not.toMatch(/unsafe-inline|wasm/);
  });
  it('a missing staff file is a 404, not the patient app', async () => {
    expect((await request(app).get('/staff/missing.js')).status).toBe(404);
  });
});
