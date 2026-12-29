import { test, expect } from '@playwright/test';
const browserOnly = !!(process.env.FOLIO_PAGES || process.env.FOLIO_LIVE);
test('review the PDF, learn cards, retry quiz mistakes and find passages', async ({ page }) => {
  const click = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 6000 });
  await page.goto('./');
  await click('Try the sample PDF');
  await click('Study');
  await expect(page.locator('.study .fact').first()).toBeVisible();
  await click('detailed');
  await expect(page.locator('.study .fact').last()).toContainText('Page 4');
  await click('Revision notes');
  await page.locator('.study summary').first().click();
  await click('Flashcards');
  await click('Reveal answer');
  await click('Note');
  await page.locator('.solution .cite').click();
  await expect(page.locator('.ink i').first()).toBeVisible();
  await click('Got it');
  await expect(page.locator('.range')).toContainText('1/');
  await click('Quiz');
  const expected = await page.locator('.meter').innerText();
  expect(expected).toContain('Question 1');
  const n = Number((await page.locator('.meter span').first().innerText()).split(' ').pop());
  expect(n).toBeGreaterThan(1);
  for (let i = 0; i < n; i++) {
    await click('Show answer and mark missed');
    await expect(page.locator('.solution')).toContainText('Take another look');
    await click(i === n - 1 ? 'See score' : 'Next question');
  }
  await expect(page.locator('.studycard')).toContainText('0 / ' + n);
  await click('Review missed (' + n + ')');
  await expect(page.locator('.meter')).toContainText('Question 1');
  await page.getByLabel('Your answer').fill('18');
  await click('Check');
  await expect(page.locator('.solution')).toContainText('Correct!');
  await click('Next question');
  await expect(page.locator('.meter')).toContainText('1 correct');
  await click('Chat');
  await click('Pages');
  await expect(page.locator('.thumb canvas').first()).toBeVisible();
  await page.getByLabel('Search all pages').fill('refund');
  await page.locator('.hit').filter({ hasText: 'Page 4' }).click();
  await expect(page.getByLabel('Page number')).toHaveValue('4');
  await click('Open notebook');
  await expect(page.getByPlaceholder('Write a note…')).not.toHaveValue('');
  await click('Close');
  await page.reload();
  await page.getByText(/Resume Harbor/).click();
  await page.setViewportSize({ width: 375, height: 760 });
  await click('Study');
  await click('Flashcards');
  await expect(page.locator('.study')).toContainText('Practice previous misses');
  await page.getByLabel('From page').selectOption('4');
  await click('Reveal answer');
  await expect(page.locator('.solution')).toContainText('Page 4');
  expect(await page.locator('.study').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThan(2);
});
test('rank passages locally with the optional MiniLM model', async ({ page, baseURL }) => {
  test.skip(!browserOnly);
  test.setTimeout(130000);
  const urls = [];
  page.on('request', (r) => {
    if (/^http/.test(r.url())) urls.push(r.method() + ' ' + r.url());
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 250));
  });
  await page.goto('./');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await button('Try the sample PDF').click();
  await button('Workspace menu').click();
  await button('Enable semantic search').click();
  await expect(button('Disable semantic search').or(page.getByRole('alert'))).toBeVisible({
    timeout: 100000,
  });
  await expect(button('Disable semantic search')).toBeVisible();
  await button('Close').click();
  await button('How much is the deposit?').click();
  await expect(page.getByRole('log')).toContainText('$25', { timeout: 15000 });
  await expect(page.getByRole('log')).not.toContainText(/unavailable/i);
  await button('Explain').click();
  await expect(page.locator('.coach')).toContainText('Connections found with MiniLM', {
    timeout: 15000,
  });
  expect(urls.some((u) => u.endsWith('.onnx'))).toBe(true);
  expect(urls.filter((u) => !u.startsWith('GET ' + baseURL))).toEqual([]);
});
test('use a fresh PDF, keep loan exceptions distinct and merge notebook backups', async ({ page }) => {
  const { makePdf } = await import('../../server/src/demo.js');
  const btn = (name) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await page.locator('input[type=file]').setInputFiles({
    name: 'Loans.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf([
      {
        title: 'Rental desk',
        text: ['Cameras are available for 48 hours.', 'Laptops are available for 7 days.'],
      },
      { title: 'Exceptions', text: ['During final exams, laptops are available for only 24 hours.'] },
    ]),
  });
  const input = page.getByLabel('Ask about this PDF');
  await input.fill('How long are laptops available');
  await input.press('Shift+Enter');
  await input.pressSequentially('during final exams?');
  await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('24 hours');
  await expect(page.getByRole('log')).not.toContainText('48 hours');
  await btn('Helpful').click();
  await expect(btn('Helpful')).toHaveAttribute('aria-pressed', 'true');
  await btn('Page 2').click();
  await expect(page.locator('.ink i').first()).toBeVisible();
  await btn('Open notebook').click();
  await page.getByPlaceholder('Write a note…').fill('Keep this note.');
  await page.locator('.sync summary').click();
  const load = (name) =>
    page.locator('.sync input').setInputFiles({
      name: 'Notes.folio.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ version: 1, pages: 2, name, note: 'Bring a charger.', status: {} }),
      ),
    });
  await load('Wrong.pdf');
  await expect(page.locator('.sync')).toContainText('Choose a Folio backup');
  await load('Loans.pdf');
  await expect(page.getByPlaceholder('Write a note…')).toHaveValue(
    'Keep this note.\n\nBring a charger.',
  );
});
