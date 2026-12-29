import { test, expect } from '@playwright/test';
test('two readers sync automatically through an isolated remoteStorage provider', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(75000);
  const files = new Map();
  const endpoints = 'https://storage.example.org';
  async function device() {
    const p = await browser.newPage({ baseURL });
    p.setDefaultTimeout(13000);
    await p.route('https://storage.example.org/**', async (route) => {
      const r = route.request(),
        url = new URL(r.url()),
        path = url.pathname;
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,PUT,OPTIONS',
        'access-control-allow-headers': 'authorization,content-type,if-match,if-none-match',
        'Access-Control-Expose-Headers': 'ETag',
      };
      const send = (body, status = 200) =>
        route.fulfill({
          status,
          headers: { ...headers, 'content-type': 'application/json', ETag: '"test"' },
          body: JSON.stringify(body),
        });
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (path.includes('webfinger'))
        return send({
          subject: 'acct:student@storage.example.org',
          links: [
            {
              rel: 'remotestorage',
              href: endpoints + '/storage/student',
              properties: {
                'http://remotestorage.io/spec/version': 'draft-dejong-remotestorage-02',
                'http://tools.ietf.org/html/rfc6749#section-4.2': endpoints + '/authorize',
              },
            },
          ],
        });
      if (path === '/authorize') {
        expect(url.searchParams.get('scope')).toContain('folio:rw');
        return route.fulfill({
          status: 302,
          headers: {
            location:
              url.searchParams.get('redirect_uri') + '#access_token=isolated-test&token_type=Bearer',
          },
        });
      }
      if (
        !path.startsWith('/storage/student/folio/') ||
        r.headers().authorization !== 'Bearer isolated-test'
      )
        return send({}, 403);
      if (path.endsWith('/')) {
        const items = Object.fromEntries(
          [...files.keys()]
            .filter((k) => k.startsWith(path))
            .map((k) => [k.slice(path.length), { ETag: 'test', 'Content-Type': 'application/json' }]),
        );
        return send({ '@context': 'http://remotestorage.io/spec/folder-description', items });
      }
      if (r.method() === 'PUT') {
        files.set(path, r.postDataJSON());
        return send({}, 201);
      }
      return files.has(path) ? send(files.get(path)) : send({}, 404);
    });
    await p.goto('./');
    await p.getByRole('button', { name: 'Try the sample PDF' }).click();
    await p.getByRole('button', { name: 'Open notebook' }).click();
    await p.locator('.cloud summary').click();
    await p.locator('.cloud input').fill('student@storage.example.org');
    await p.getByRole('button', { name: 'Connect account' }).click();
    await expect(p.locator('.cloud small')).toContainText('Cloud updated', { timeout: 16000 });
    return p;
  }
  const a = await device();
  const note = (p) => p.getByPlaceholder('Write a note…');
  await note(a).fill('Read page four');
  await expect.poll(() => [...files.values()].some((v) => v.note === 'Read page four')).toBeTruthy();
  const b = await device();
  await expect(note(b)).toHaveValue('Read page four');
  await note(b).fill('Read page four tomorrow');
  await expect
    .poll(() => [...files.values()].some((v) => v.note === 'Read page four tomorrow'))
    .toBeTruthy();
  await a.bringToFront();
  await expect(note(a)).toHaveValue('Read page four tomorrow', { timeout: 25000 });
  await a.getByRole('button', { name: 'Disconnect' }).click();
  await note(a).fill('Local only');
  await expect(a.locator('.cloud small')).toContainText('Stopped');
  expect(JSON.stringify([...files.values()])).not.toMatch(/Harbor Bikes|Local only|%PDF/);
  await a.close();
  await b.close();
});
