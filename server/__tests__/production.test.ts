// @vitest-environment node
/**
 * Production regression tests for shared middleware, CSP hashes and static SPA routing.
 * @inputs Temporary build fixtures; no production data or network services
 * @exports None
 */
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import request from 'supertest';

const fixture = mkdtempSync(path.join(tmpdir(), 'translator-production-'));
const inline = 'window.consentReady = true;';
let app: import('express').Express;

beforeAll(async () => {
  mkdirSync(path.join(fixture, 'dist/assets'), { recursive: true });
  writeFileSync(path.join(fixture, 'dist/index.html'), `<html><script>${inline}</script>Landing</html>`);
  writeFileSync(path.join(fixture, 'dist/app.html'), '<html>Translator</html>');
  writeFileSync(path.join(fixture, 'dist/sw.js'), '// service worker');
  writeFileSync(path.join(fixture, 'dist/assets/app-hash.js'), 'x'.repeat(2048));
  vi.stubEnv('NODE_ENV', 'production');
  vi.spyOn(process, 'cwd').mockReturnValue(fixture);
  vi.resetModules();
  app = (await import('../app')).app;
  (await import('../static')).serveStatic(app);
});

afterAll(() => {
  vi.restoreAllMocks(); vi.unstubAllEnvs();
  rmSync(fixture, { recursive: true, force: true });
});

describe('production server', () => {
  it('serves landing and app routes with security headers', async () => {
    for (const route of ['/', '/app', '/app/settings']) {
      const response = await request(app).get(route);
      expect(response.status).toBe(200);
      expect(response.headers['x-powered-by']).toBeUndefined();
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['strict-transport-security']).toContain('max-age=');
      expect(response.text).toContain(route === '/' ? 'Landing' : 'Translator');
    }
  });
  it('permits exact shipped inline scripts without unsafe-inline script execution', async () => {
    const response = await request(app).get('/');
    const csp = response.headers['content-security-policy'];
    const hash = createHash('sha256').update(inline).digest('base64');
    expect(csp).toContain(`'sha256-${hash}'`);
    expect(csp.split(';').find((directive: string) => directive.trim().startsWith('script-src')))
      .not.toContain("'unsafe-inline'");
  });
  it('uses long cache lifetimes only for hashed assets and never for the worker', async () => {
    expect((await request(app).get('/assets/app-hash.js')).headers['cache-control']).toContain('immutable');
    expect((await request(app).get('/sw.js')).headers['cache-control']).toContain('no-store');
  });
  it('enforces body limits in production instead of throwing and crashing', async () => {
    const response = await request(app).post('/api/example').send({ payload: 'x'.repeat(20_000) });
    expect(response.status).toBe(413);
    expect((await request(app).get('/health')).status).toBe(200);
  });
});
