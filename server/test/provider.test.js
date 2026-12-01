import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { answerQuestion } from '../src/assistant.js';
import { createEmbedder, createGenerator } from '../src/provider.js';

async function endpoint(t, respond) {
  const requests = [];
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const chunk of request) parts.push(chunk);
    const input = { path: request.url, body: JSON.parse(Buffer.concat(parts)), auth: request.headers.authorization };
    requests.push(input);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(respond(input, requests.length)));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { requests, url: `http://127.0.0.1:${server.address().port}/v1` };
}

test('one model tool call can recover missing sources and return a verified quotation', async (t) => {
  const quote = 'For repairs, report a flat tire to the Pier 4 desk.';
  const tool = { id: 'search-1', type: 'function', function: { name: 'search_pdf', arguments: '{"query":"flat tire repairs"}' } };
  const { url, requests } = await endpoint(t, (_, step) => ({
    choices: [{ message: step === 1 ? { content: null, tool_calls: [tool] }
      : { content: JSON.stringify({ claims: [{ text: 'Report it to the Pier 4 desk.', sourceId: 'p3', quote }] }) } }],
  }));
  const generator = createGenerator({ CHAT_BASE_URL: url, CHAT_MODEL: 'test-chat' });
  const result = await answerQuestion({
    question: 'What if I get a puncture?',
    document: { chunks: [{ id: 'p3', page: 3, text: quote }] },
    history: [],
    generator,
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].path, '/v1/chat/completions');
  assert.deepEqual(JSON.parse(requests[0].body.messages[1].content).sources, []);
  assert.deepEqual(JSON.parse(requests[1].body.messages.at(-1).content), [{ id: 'p3', page: 3, text: quote }]);
  assert.equal(requests[1].body.tool_choice, 'none');
  assert.equal(result.mode, 'model');
  assert.deepEqual(result.claims[0].citation, { page: 3, quote });
});

test('embeddings are aligned by response index and malformed batches are rejected', async (t) => {
  const { url, requests } = await endpoint(t, (_, call) => ({
    data: call === 1 ? [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }]
      : [{ index: 0, embedding: ['bad'] }],
  }));
  const embedder = createEmbedder({ EMBEDDING_BASE_URL: url, EMBEDDING_MODEL: 'test-embed', EMBEDDING_API_KEY: 'test-key' });
  assert.deepEqual(await embedder.embed(['a', 'b']), [[1, 0], [0, 1]]);
  assert.deepEqual(requests[0].body.input, ['a', 'b']);
  assert.equal(requests[0].auth, 'Bearer test-key');
  await assert.rejects(embedder.embed(['a']), /Invalid embedding response/);
});
