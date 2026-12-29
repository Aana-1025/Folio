import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion } from '../src/assistant.js';
import { chunkPages } from '../src/text.js';
import { suggestions } from '../src/search.js';
const pages = [
  [
    'Study spaces',
    'The North Room closes at 8 pm on weekdays.',
    'The South Room closes at 6 pm on weekdays.',
    'Both rooms close at 4 pm on weekends.',
  ],
  [
    'Membership',
    'Student membership costs $15 per year.',
    'Staff membership costs $40 per year.',
    'Visitors must show photo identification at the front desk.',
  ],
  [
    'Borrowing',
    'Undergraduates may borrow five books at a time.',
    'Graduate students may borrow twelve books at a time.',
    'Books are due after 21 days.',
  ],
  [
    'Returns',
    'The book return chute is beside the south entrance.',
    'Late returns incur a charge of $2 per day.',
    'The maximum late fee is $20.',
  ],
  [
    'Equipment',
    'Cameras are available for 48 hours.',
    'Laptops are available for 7 days.',
    'Equipment cannot be renewed.',
  ],
  [
    'Exceptions',
    'During final exams, laptops are available for only 24 hours.',
    'Lost laptops must be reported to the front desk within 12 hours.',
  ],
  [
    'Closures',
    'The library is closed for renovations from July 2 to July 12.',
    'During renovations, all late fees are waived.',
  ],
];

const document = {
  chunks: chunkPages(
    pages.map(([heading, ...lines], i) => ({ page: i + 1, text: [heading, ...lines].join('\n') })),
  ),
};
test('starter questions preserve the action and lead to cited answers', async () => {
  const prompts = suggestions(document.chunks);
  assert.ok(prompts.includes('When must lost laptops be reported?'));
  assert.ok(prompts.includes('What must visitors show?'));
  for (const question of prompts) {
    const a = await answerQuestion({ document, question, history: [] });
    assert.equal(a.status, 'answered', question);
    assert.ok(a.claims.length);
  }
});
const cases = [
  ['How long are laptops available?', /7 days/, /24 hours/],
  ['How long can I borrow a laptop?', /7 days/],
  ['How long can I borrow a laptop during final exams?', /24 hours/],
  ['What are the late fees?', /\$2 per day/, /\$20/, /waived/],
  ['How much is the late fee during renovations?', /waived/],
  ['Can I renew a laptop?', /cannot be renewed/],
  ['Do visitors need ID?', /photo identification/],
  ['How much is alumni membership?'],
  ['How much is student membership and staff membership?', /\$15/, /\$40/],
  ['Which membership is cheaper?', /\$15/, /\$40/],
  ['How many books can undergraduates borrow?', /five books/],
  ['What is the difference between the North Room and South Room closing times?', /8 pm/, /6 pm/],
  ['Are laptops available for 48 hours?', /7 days/],
  ['When does the North Room close on weekends?', /4 pm/],
  ['How much does printing cost?'],
  ['How long can I borrow a laptop during winter break?'],
  ['What is the student membership cost per month?', /per year/],
  ['Summarize this PDF', /final exams/, /renovation/],
];
for (const [question, ...patterns] of cases)
  test(question, async () => {
    const a = await answerQuestion({ document, question, history: [] });
    const quotes = a.claims.map((c) => c.text).join(' ');
    if (!patterns.length) assert.equal(a.status, 'insufficient', quotes);
    for (const pattern of patterns) assert.match(quotes, pattern);
    for (const { citation } of a.claims) assert.ok(pages[citation.page - 1].includes(citation.quote));
    if (question.includes('weekends')) assert.doesNotMatch(quotes, /weekdays/);
    if (question.includes('48 hours')) assert.doesNotMatch(quotes, /Cameras/);
    if (question.includes('difference')) assert.match(a.message, /2 hours/);
    if (question.includes('cheaper')) assert.match(a.message, /25/);
    if (question.includes('per month')) assert.match(a.message, /billing period/);
  });

test('a follow-up can narrow an earlier question without carrying over an unrelated fee', async () => {
  const first = await answerQuestion({
    document,
    question: 'How long can I borrow a laptop?',
    history: [],
  });
  const exams = await answerQuestion({
    document,
    question: 'What about during final exams?',
    history: [first],
  });
  assert.equal(exams.claims[0].citation.page, 6);
  assert.match(exams.claims[0].text, /24 hours/);
  const price = await answerQuestion({ document, question: 'How much does it cost?', history: [first] });
  assert.equal(price.status, 'insufficient');
});

test('even a very high similarity cannot move a camera duration onto laptops', async () => {
  const similarities = new Map([
    [pages[4][1], 0.99],
    [pages[4][2], 0.45],
  ]);
  const a = await answerQuestion({
    document,
    question: 'How long can I borrow a laptop?',
    history: [],
    similarities,
  });
  assert.match(a.claims[0].text, /7 days/);
});

test('flag contradictory prices and keep both page references', async () => {
  const chunks = chunkPages(
    [1, 2].map((page) => ({ page, text: 'A locker costs $' + page + ' per day.' })),
  );
  const a = await answerQuestion({
    document: { chunks },
    question: 'How much does a locker cost?',
    history: [],
  });
  assert.match(a.message, /conflicting/);
  assert.deepEqual(
    a.claims.map((c) => c.citation.page),
    [1, 2],
  );
});
