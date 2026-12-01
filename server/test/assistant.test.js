import assert from 'node:assert/strict';
import test from 'node:test';
import { answerQuestion, attachEmbeddings } from '../src/assistant.js';
import { makePdf } from '../src/demo.js';
import { chunkPages, extractPdf } from '../src/pdf.js';
import { retrieve } from '../src/search.js';

test('chunks remain bounded and preserve pages on long text without spaces', () => {
  const chunks = chunkPages([
    { page: 3, text: '界'.repeat(2500) },
    { page: 4, text: 'A separate source page.' },
  ]);
  assert.deepEqual(chunks.map(({ page }) => page), [3, 3, 3, 3, 4]);
  assert.ok(chunks.every(({ text }) => text.length <= 920));
  assert.equal(chunks.at(-1).text, 'A separate source page.');
});

test('a genuine semantic-only match can reach the answer model', async () => {
  const chunks = [
    { id: 'a', page: 1, text: 'Leave your bicycle at the Pier 4 desk.', embedding: [1, 0] },
    { id: 'b', page: 2, text: 'Deposits are refunded on weekdays.', embedding: [0, 1] },
  ];
  const question = 'Where is dropoff permitted?';
  assert.deepEqual(retrieve(chunks, question), []);
  const embedder = { profile: 'test', embed: async () => [[1, 0]] };
  const generator = { generate: async ({ sources }) => {
    assert.deepEqual(sources.map(({ id }) => id), ['a']);
    return { claims: [{ sourceId: 'a', text: 'Drop it off at Pier 4.', quote: 'Leave your bicycle at the Pier 4 desk.' }] };
  } };
  const result = await answerQuestion({ question, document: { chunks, embeddingProfile: 'test' }, history: [], embedder, generator });
  assert.equal(result.mode, 'model');
  assert.equal(result.retrieval, 'hybrid');
  assert.deepEqual(result.claims[0].citation, { page: 1, quote: chunks[0].text });
});

test('a nonexistent source ID or fabricated quote falls back to verifiable text', async () => {
  const document = await extractPdf(makePdf());
  const question = 'When will I receive my deposit refund?';
  for (const sourceId of ['p4-4', 'fake-page']) {
    const generator = { generate: async () => ({ claims: [{ sourceId, text: 'One day.', quote: 'You get the money in one day.' }] }) };
    const result = await answerQuestion({ question, document, history: [], generator });
    assert.equal(result.mode, 'extractive');
    assert.match(result.notice, /could not be verified/);
    assert.match(result.claims[0].text, /three business days/);
    assert.equal(result.claims[0].citation.page, 4);
  }
});

test('a model abstention stays an abstention even when keyword evidence exists', async () => {
  const document = await extractPdf(makePdf());
  const generator = { generate: async () => ({ claims: [] }) };
  const result = await answerQuestion({ question: 'When will I receive my deposit refund?', document, history: [], generator });
  assert.equal(result.status, 'insufficient');
  assert.deepEqual(result.claims, []);
});

test('the previous question resolves an ambiguous follow-up without carrying over its answer', async () => {
  const document = { chunks: [
    { id: 'p2', page: 2, text: 'A booking service fee is $9.' },
    { id: 'p3', page: 3, text: 'The equipment replacement fee is $18.' },
  ] };
  const question = 'What about the fee?';
  const isolated = await answerQuestion({ question, document, history: [] });
  assert.equal(isolated.claims[0].citation.page, 2);
  const history = [{ question: 'What is the equipment replacement policy?', status: 'answered', claims: [{ text: 'Unverified previous answer.' }] }];
  const contextual = await answerQuestion({ question, document, history });
  assert.equal(contextual.claims[0].citation.page, 3);
  assert.match(contextual.claims[0].text, /\$18/);
});

test('a failed embedding batch leaves a complete keyword index and no mixed vectors', async () => {
  const chunks = Array.from({ length: 33 }, (_, i) => ({ id: String(i), page: 1, text: 'Some page text.' }));
  const embedder = {
    profile: 'broken',
    embed: async (batch) => {
      if (batch.length === 1) throw new Error('Endpoint unavailable');
      return batch.map(() => [1, 0]);
    },
  };
  assert.deepEqual(await attachEmbeddings(chunks, embedder), { chunks, embeddingProfile: null });
});
