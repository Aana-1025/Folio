import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A separate, file-backed remoteStorage server. The isolated account exists
// only for this test. Use an in-process reverse proxy instead of public DNS.
test('Armadietto authenticates two separate profiles and persists their notebook', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(!process.env.FOLIO_RS, 'Run with the separate cloud-check dependencies installed');
  test.setTimeout(110000);
  const require = createRequire(new URL('../../checks/remote/package.json', import.meta.url));
  const Armadietto = require('armadietto');
  const dir = await mkdtemp(join(tmpdir(), 'folio-storage-'));
  const password = randomUUID();
  const username = 'reader';
  const provider = 'folio-storage.test';
  const store = new Armadietto.FileTree({ path: dir });
  const app = new Armadietto({
    store,
    http: { host: '127.0.0.1', port: 0 },
    logging: { stdout: ['error'] },
    allow: { signup: false },
  });
  const server = createServer(app.handle.bind(app));
  const contexts = [];
  const writes = new Set();
  try {
    await store.createUser({ username, email: 'reader@example.test', password });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const endpoint = 'http://127.0.0.1:' + server.address().port;
    async function reader() {
      const ctx = await browser.newContext({ baseURL });
      contexts.push(ctx);
      const page = await ctx.newPage();
      page.setDefaultTimeout(15000);
      await ctx.route('https://' + provider + '/**', async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        const response = await route.fetch({
          url: endpoint + url.pathname + url.search,
          headers: { ...req.headers(), 'x-forwarded-host': provider, 'x-forwarded-proto': 'https' },
          maxRedirects: 0,
        });
        if (req.method() === 'PUT' && response.ok()) writes.add(url.pathname);
        // Playwright's WebKit proxy cannot fulfill an HTTP 302. Follow the
        // server's actual OAuth Location in the test page instead.
        if (browserName === 'webkit' && response.status() === 302 && req.isNavigationRequest()) {
          const target = new URL(response.headers().location, url);
          if (target.origin !== new URL(baseURL).origin && target.origin !== url.origin)
            throw Error('Unexpected authorization redirect');
          return route.fulfill({
            contentType: 'text/html',
            body: '<script>location.replace(' + JSON.stringify(target.href) + ')</script>',
          });
        }
        await route.fulfill({ response });
      });
      await page.goto('./');
      const btn = (name) => page.getByRole('button', { name, exact: true });
      await btn('Try the sample PDF').click();
      await btn('Open notebook').click();
      await page.locator('.cloud summary').click();
      await page.locator('.cloud input').fill(username + '@' + provider);
      await btn('Connect account').click();
      await page.waitForURL('https://' + provider + '/oauth/**');
      await expect(page.locator('input[name=scope]')).toHaveValue(/folio:rw/);
      await page.locator('input[name=password]').fill(password);
      await page.locator('button[name=allow]').click();
      await expect(page.locator('.cloud small')).toContainText('Cloud updated', { timeout: 20000 });
      return { page, btn, note: page.getByPlaceholder('Write a note…') };
    }
    const a = await reader();
    await a.note.fill('Review the timing rule');
    await a.btn('Close').click();
    await a.btn('Study').click();
    await a.btn('Flashcards').click();
    await a.btn('Reveal answer').click();
    await a.btn('Got it').click();
    await expect.poll(() => writes.size).toBe(1);
    await a.btn('Open notebook').click();
    const b = await reader();
    await expect(b.note).toHaveValue('Review the timing rule', { timeout: 25000 });
    await b.btn('Close').click();
    await b.btn('Study').click();
    await expect(b.page.locator('.range')).toContainText('1/', { timeout: 25000 });
    await b.btn('Open notebook').click();
    await b.note.fill('Reviewed from the second profile');
    await expect.poll(() => writes.size).toBe(2);
    await expect(a.note).toHaveValue('Reviewed from the second profile', { timeout: 30000 });
    expect(
      [...writes].every((p) => p.startsWith('/storage/reader/folio/') && p.endsWith('.json')),
    ).toBeTruthy();
    await b.btn('Disconnect').click();
    await a.btn('Disconnect').click();
  } finally {
    await Promise.all(contexts.map((c) => c.unrouteAll({ behavior: 'wait' })));
    await Promise.all(contexts.map((c) => c.close()));
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
