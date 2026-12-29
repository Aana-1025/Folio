import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = (name) => import(pathToFileURL(resolve(import.meta.dirname, '../src', name)));
const { answerQuestion } = await source('assistant.js');
const { makePdf } = await source('demo.js');
const { extractPdf } = await source('pdf.js');
const guide = await extractPdf(makePdf());

function ask(question, document = guide, generator) {
  return answerQuestion({ question, document, generator, history: [] });
}

// Verify the passage itself because the pickup and return times share a page.
function expectEvidence(result, page, phrase) {
  const citations = result.claims.map((claim) => claim.citation);
  assert.ok(
    result.status === 'answered' && citations.some((c) => c.page === page && phrase.test(c.quote)),
    `Expected page ${page} with ${phrase}. Got ${result.status} ${JSON.stringify(citations)}`,
  );
}

const supported = [
  ['How much is the deposit?', 4, /\$25/],
  ['Are helmets included?', 3, /helmet/i],
  ['What time do I have to return my bike?', 2, /6:00 p\.m\./i],
  ['How long can I rent a bike?', 1, /48 hours/i],
  ['Where do I pick up my bike?', 2, /Pier 4/i],
  ['What if I get a puncture?', 3, /frame number/i],
  ['Can I keep the bike longer?', 1, /24-hour extension/i],
];
for (const [question, page, phrase] of supported) {
  test(question, async () => expectEvidence(await ask(question), page, phrase));
}

for (const question of [
  'Can I pay the deposit in cash?',
  'How much is a lost key?',
  'Is my deposit insured?',
  'What color is the bike?',
]) {
  test(`Insufficient evidence | ${question}`, async () => {
    const result = await ask(question);
    assert.equal(result.status, 'insufficient', JSON.stringify(result.claims));
    assert.deepEqual(result.claims, []);
  });
}

test('A two-part question needs evidence for both amount and timing', async () => {
  const result = await ask('How much is the deposit and when do I get it back?');
  expectEvidence(result, 4, /\$25/);
  expectEvidence(result, 4, /three business days/i);
});

test('A real quotation cannot justify a conflicting generated amount', async () => {
  const quote = 'A refundable deposit of $25 is collected at pickup.';
  let called = false;
  const generator = {
    async generate({ sources }) {
      const source = sources.find((s) => s.text.includes(quote));
      if (!source) throw new Error('Missing correct passage');
      called = true;
      return { claims: [{ sourceId: source.id, text: 'The deposit is $75.', quote }] };
    },
  };
  const result = await ask('How much is the deposit?', guide, generator);
  assert.ok(called, 'The test double needs the real quote as input.');
  assert.doesNotMatch(result.claims.map((c) => c.text).join(' '), /\$75/);
  if (result.status === 'answered') expectEvidence(result, 4, /\$25/);
  else assert.equal(result.status, 'insufficient');
});

test('A short, complete answer in a second PDF is still usable', async () => {
  const document = await extractPdf(
    makePdf([
      {
        title: 'Visitor information',
        text: ['The front desk is staffed throughout the afternoon.', 'Parking is free.'],
      },
    ]),
  );
  expectEvidence(await ask('Is parking free?', document), 1, /Parking is free/i);
});
