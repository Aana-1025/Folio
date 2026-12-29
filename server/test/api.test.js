import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { makePdf } from '../src/demo.js';
import { maxBytes } from '../src/pdf.js';
import { createStore } from '../src/store.js';

async function launch(t, { store = createStore(':memory:'), generator, users } = {}) {
  const server = createApp({ store, generator, users }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  });
  const { port } = server.address();
  return (path, options) => fetch(`http://127.0.0.1:${port}/api${path}`, options);
}

function upload(request, pdf, name = 'field-guide.pdf') {
  const body = new FormData();
  body.append('pdf', new Blob([pdf], { type: 'application/pdf' }), name);
  return request('/workspaces', { method: 'POST', body });
}

function ask(request, id, question) {
  return request(`/workspaces/${id}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
}

test('upload indexes every page, serves original bytes, and isolates sessions', async (t) => {
  const api = await launch(t);
  const pdf = makePdf();
  const separate = makePdf([{ title: 'Orchid care', text: ['Orchids should receive filtered light.'] }]);
  const [first, second] = await Promise.all([upload(api, pdf), upload(api, separate, 'orchids.pdf')]);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const [a, b] = await Promise.all([first.json(), second.json()]);
  assert.notEqual(a.id, b.id);
  assert.equal(a.pageCount, 4);
  const pdfResponse = await api(`/workspaces/${a.id}/pdf`);
  assert.equal(pdfResponse.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(Buffer.from(await pdfResponse.arrayBuffer()), pdf);

  const response = await ask(api, a.id, 'When will I receive my deposit refund?');
  const answer = await response.json();
  assert.equal(answer.claims[0].citation.page, 4);
  assert.match(answer.claims[0].citation.quote, /three business days/);
  const refused = await (await ask(api, b.id, 'When will I receive my deposit refund?')).json();
  assert.equal(refused.status, 'insufficient');
  assert.deepEqual(refused.claims, []);
  const reopened = await (await api(`/workspaces/${a.id}`)).json();
  assert.deepEqual(reopened.turns, [answer]);
});

test('rejects malformed, oversized and over-page-limit uploads and invalid questions', async (t) => {
  const api = await launch(t);
  assert.equal((await upload(api, Buffer.from('fake'))).status, 415);
  assert.equal((await upload(api, Buffer.from('%PDF-1.4\ninvalid'))).status, 422);
  assert.equal((await upload(api, Buffer.alloc(maxBytes + 1))).status, 413);
  const tooMany = makePdf(
    Array.from({ length: 101 }, () => ({ title: 'Extra page', text: ['Extra text.'] })),
  );
  assert.equal((await upload(api, tooMany)).status, 422);
  assert.equal((await ask(api, 'missing', 1)).status, 400);
  assert.equal((await ask(api, 'missing', 'Valid question?')).status, 404);
});

test('follow-up history survives database reopen and delete cascades to turns', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'folio-test-'));
  const file = join(dir, 'test.sqlite');
  const store = createStore(file);
  const api = await launch(t, { store });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const demo = await (await api('/demo', { method: 'POST' })).json();
  await (await ask(api, demo.id, 'How long do standard bike loans last?')).json();
  const followUp = await (await ask(api, demo.id, 'Can it be extended?')).json();
  assert.equal(followUp.usedContext, true);
  assert.match(followUp.claims[0].text, /24-hour extension/);
  const reopened = createStore(file);
  try {
    assert.equal(reopened.turns(demo.id).length, 2);
    assert.deepEqual(reopened.metadata(demo.id), store.metadata(demo.id));
    assert.equal((await api(`/workspaces/${demo.id}`, { method: 'DELETE' })).status, 204);
    assert.deepEqual(reopened.turns(demo.id), []);
    assert.equal((await api(`/workspaces/${demo.id}/pdf`)).status, 404);
  } finally {
    reopened.close();
  }
});

test('serializes questions and deletion while a model answer is in flight', async (t) => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const api = await launch(t, {
    generator: {
      generate: async () => {
        entered.resolve();
        await release.promise;
        return { claims: [] };
      },
    },
  });
  const demo = await (await api('/demo', { method: 'POST' })).json();
  const pending = ask(api, demo.id, 'When will I receive my deposit refund?');
  try {
    await entered.promise;
    assert.equal((await ask(api, demo.id, 'How long do standard bike loans last?')).status, 409);
    assert.equal((await api(`/workspaces/${demo.id}`, { method: 'DELETE' })).status, 409);
  } finally {
    release.resolve();
  }
  assert.equal((await pending).status, 200);
  assert.equal((await api(`/workspaces/${demo.id}`, { method: 'DELETE' })).status, 204);
});

test('configured users cannot open or delete another reader’s workspace', async (t) => {
  const api = await launch(t, { users: { alice: 'one', bob: 'two' } });
  const headers = (pair) => ({ Authorization: 'Basic ' + Buffer.from(pair).toString('base64') });
  assert.equal((await api('/health')).status, 401);
  const doc = await (await api('/demo', { method: 'POST', headers: headers('alice:one') })).json();
  const path = '/workspaces/' + doc.id;
  for (const [suffix, method] of [
    ['', 'GET'],
    ['/pdf', 'GET'],
    ['/chat', 'POST'],
    ['', 'DELETE'],
  ]) {
    assert.equal((await api(path + suffix, { method, headers: headers('bob:two') })).status, 404);
  }
  assert.equal((await api(path, { headers: headers('alice:one') })).status, 200);
});
