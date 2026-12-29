import { test, expect } from '@playwright/test';
import { merge, change, view } from '../src/sync.js';
import { supported } from '../src/coach.js';
test('offline changes retain both note edits and per-card ratings', () => {
  const a = 'reader-a',
    b = 'reader-b';
  const initial = { v: 1, doc: 'test', clock: {}, cards: {}, note: '' };
  const parent = change(initial, a, 'Earlier', {});
  const left = change(parent, a, 'Read more', { '1-a': true }),
    right = change(parent, b, 'Try again', { '2-b': false });
  const merged = merge([left, right]);
  expect(merge([right, left, parent])).toEqual(merged);
  expect(view(merged).note).toContain('Read more');
  expect(view(merged).note).toContain('Try again');
  expect(view(merged).status).toEqual({ '1-a': true, '2-b': false });
  const cleared = change(merged, b, '', view(merged).status);
  expect(merge([left, right, cleared]).note).toBe('');
});
test('reject explanations that introduce a fee or reverse a restriction', () => {
  expect(supported('A deposit of $100 is due.', 'A deposit of $25 is due.')).toBe(false);
  expect(supported('The deposit is due.', 'The deposit of $25 is due.')).toBe(false);
  expect(supported('Refunds take three days.', 'Refunds take three business days.')).toBe(false);
  expect(supported('Refunds take three hours.', 'Refunds take three days.')).toBe(false);
  expect(supported('The equipment can be returned.', 'The equipment cannot be returned.')).toBe(false);
});
test('explain a chat answer and check a simulated browser model response', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(globalThis, 'LanguageModel', {
      value: {
        availability: async () => 'available',
        create: async () => ({
          prompt: async (text) =>
            text.includes('step by step')
              ? 'Deposit refunds take 50 days.'
              : 'The deposit refund goes to the original payment method within three business days after check-in.',
          destroy() {},
        }),
      },
    }),
  );
  await page.goto('./');
  const btn = (name) => page.getByRole('button', { name, exact: true });
  await btn('Try the sample PDF').click();
  const field = page.getByLabel('Ask about this PDF');
  await field.fill('Explain when I get my money back in simple words');
  await field.press('Enter');
  await expect(page.locator('.coach')).toContainText('Time limit');
  await expect(page.locator('.coach')).toContainText('Count from here');
  await btn('Explain simply').click();
  await expect(page.locator('.tutor')).toContainText('AI explanation');
  await btn('Step by step').click();
  await expect(page.locator('.tutor')).toContainText('couldn’t verify');
  await expect(page.locator('.tutor')).not.toContainText('50 days');
  await page.getByRole('dialog').getByRole('button', { name: 'Page 4', exact: true }).click();
  await expect(page.locator('.ink i').first()).toBeVisible();
});
test('folder autosave survives a reload using a browser-private test directory', async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
  });
  const btn = (name) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await btn('Try the sample PDF').click();
  await btn('Open notebook').click();
  await page.locator('.cloud summary').click();
  await btn('Choose synced folder').click();
  await expect(page.locator('.cloud small')).toContainText('Folder updated');
  await page.getByPlaceholder('Write a note…').fill('Study before lunch');
  const snapshot = () =>
    page.evaluate(async () => {
      let root = await navigator.storage.getDirectory();
      const docs = await root.getDirectoryHandle('Folio notebooks');
      for await (const dir of docs.values())
        for await (const item of dir.values()) {
          const f = await item.getFile();
          if (f.size) return JSON.parse(await f.text());
        }
      return {};
    });
  await expect.poll(async () => (await snapshot()).note).toBe('Study before lunch');
  await page.reload();
  await page.getByText(/Resume Harbor/).click();
  await btn('Study').click();
  await btn('Flashcards').click();
  await btn('Reveal answer').click();
  await btn('Got it').click();
  await expect.poll(async () => Object.values((await snapshot()).cards).length).toBe(1);
});
