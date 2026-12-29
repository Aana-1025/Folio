import { test, expect } from '@playwright/test';
import { faithful, explainParts, findDetail } from '../src/portable.js';

test('keep the condition, amount, negation and time window', () => {
  expect(
    faithful(
      'Laptops are available for only 24 hours.',
      'During final exams, laptops are available for only 24 hours.',
    ),
  ).toBe(false);
  expect(
    faithful(
      'A deposit of $25 is collected at pickup.',
      'A refundable deposit of $25 is collected at pickup.',
    ),
  ).toBe(false);
  expect(faithful('Cameras are available for 48 hours.', 'Cameras are available for 48 minutes.')).toBe(
    false,
  );
  expect(faithful('Cameras can be renewed.', 'Cameras cannot be renewed.')).toBe(false);
  expect(findDetail('A fee of $25.', '5')).toBeNull();
  expect(findDetail('A fee of $25.', '25')).toBeNull();
  expect(findDetail('A fee of $25.', '$25').span).toBe('$25');
  expect(findDetail('Of 10%, 10% returned.', '10%')).toBeNull();
  expect(findDetail('Of 10%, 9% returned.', '15%')).toBeNull();
  expect(explainParts('We used a model with a width of 128.', 'simple')).toContain('width is 128');
  expect(explainParts('We hold out 25% of exam- ples.', 'simple')).toContain('25 out of every 100');
  expect(explainParts('git branch list all branches', 'simple')).toBe(
    'Use git branch to list all branches.',
  );
  expect(explainParts('A refundable deposit of $25 is collected at pickup.', 'simple')).toMatch(
    /refundable deposit of \$25/i,
  );
});
test('real portable model explains and breaks down a source without a browser AI API', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(240000);
  page.setDefaultTimeout(18000);
  await page.addInitScript(() =>
    Object.defineProperty(globalThis, 'LanguageModel', { value: undefined, configurable: true }),
  );
  const urls = [];
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) urls.push(r.url());
  });
  page.on('pageerror', (e) => console.error(e.message.slice(0, 120)));
  const btn = (name) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await btn('Try the sample PDF').click();
  await btn('How much is the deposit?').click();
  await btn('Explain').click();
  expect(urls.filter((u) => u.includes('/ai/flan/'))).toHaveLength(0);
  await btn('Explain simply').click();
  await expect(page.locator('.draft')).toContainText('$25', { timeout: 180000 });
  await expect(page.locator('.draft')).toContainText(/refundable/i);
  await expect(page.locator('.tutor')).toContainText('AI explanation · FLAN-T5');
  await expect(page.locator('.tutor')).not.toContainText('could not load');
  expect(urls.filter((u) => u.endsWith('.onnx'))).toHaveLength(2);
  await btn('Step by step').click();
  await expect(page.locator('.draft')).toContainText('Amount', { timeout: 40000 });
  await expect(page.locator('.tutor')).not.toContainText('could not load');
  expect(urls.every((url) => url.startsWith(baseURL))).toBeTruthy();
});
test('reading guide remains usable if model files cannot load', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(globalThis, 'LanguageModel', { value: undefined, configurable: true }),
  );
  await page.route('**/ai/**', (r) => r.abort());
  await page.goto('./');
  const btn = (name) => page.getByRole('button', { name, exact: true });
  await btn('Try the sample PDF').click();
  await btn('How much is the deposit?').click();
  await btn('Explain').click();
  await btn('Explain simply').click();
  await expect(page.locator('.tutor')).toContainText('could not load');
  await expect(page.locator('.draft')).toContainText('$25');
});
