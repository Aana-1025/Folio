import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

test('read a scanned page locally and cite it', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  const unexpected = [];
  if (process.env.FOLIO_PAGES || process.env.FOLIO_LIVE)
    page.on('request', (request) => {
      if (!/^https?:/.test(request.url())) return;
      if (!request.url().startsWith(baseURL) || request.method() !== 'GET')
        unexpected.push(request.url());
    });
  await page.goto('./');
  await page.getByLabel(/English OCR/).check();
  await page
    .locator('input[type=file]')
    .setInputFiles(fileURLToPath(new URL('./scan.pdf', import.meta.url)));
  const field = page.getByLabel('Ask about this PDF');
  await expect(field).toBeVisible({ timeout: 60000 });
  await field.fill('When does the library open?');
  await field.press('Enter');
  await expect(page.getByRole('log')).toContainText(/noon/i);
  await page.getByRole('button', { name: 'Page 1', exact: true }).click();
  await expect(page.getByLabel('Page number')).toHaveValue('1');
  expect(unexpected).toEqual([]);
});
test('follow a passage, revisit it and use a narrow screen', async ({ page }) => {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const capture = async (name) => {
    if (process.env.FOLIO_CAPTURE) await page.screenshot({ path: '../docs/folio-' + name + '.png' });
  };
  await page.goto('./');
  await expect
    .poll(() =>
      page
        .getByRole('button', { name: 'Folio home' })
        .locator('img')
        .evaluate((img) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
  await capture('home');
  await button('Try the sample PDF').click();
  await button('How much is the deposit?').click();
  await expect(page.getByRole('log')).toContainText('$25');
  const question = page.getByLabel('Ask about this PDF');
  await question.fill('When will I receive my deposit refund?');
  await question.press('Enter');
  await expect(page.getByRole('log')).toContainText('three business days');
  await button('Page 4').last().click();
  await expect(page.locator('.ink i').first()).toBeVisible();
  await expect(page.getByLabel('Page number')).toHaveValue('4');
  await page.mouse.move(4, 4);
  await page.evaluate(() => document.fonts.ready);
  await capture('workspace');
  await button('Save answer').last().click();
  await button('Workspace menu').click();
  await button('Notes').click();
  await page.getByPlaceholder('Write a note…').fill('Refund terms');
  await button('Close').click();
  await page.reload();
  await page.getByText(/Resume Harbor/).click();
  await expect(page.getByRole('log')).toContainText('three business days');
  await button('Workspace menu').click();
  await button('Notes').click();
  await expect(page.getByPlaceholder('Write a note…')).toHaveValue('Refund terms');
  await button('Close').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Page 4').last().click();
  await expect(page.locator('.ink i').first()).toBeVisible();
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  await button('Questions').click();
  await expect(question).toBeVisible();
  await button('Delete PDF').click();
  await button('Confirm delete').click();
  await expect(button('Try the sample PDF')).toBeVisible();
});

test('upload, compare documents and export sources', async ({ page }) => {
  const { makePdf } = await import('../../server/src/demo.js');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await page.locator('input[type=file]').setInputFiles({
    name: 'Garden.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf([{ title: 'Garden rules', text: ['The deposit is $40 per visitor.'] }]),
  });
  await button('New PDF').click();
  await button('Try the sample PDF').click();
  await button('Workspace menu').click();
  await page.getByLabel('Compare Garden.pdf').check();
  await button('Compare 2 PDFs').click();
  await button('How much is the deposit?').click();
  const results = page.getByRole('dialog');
  await expect(results).toContainText('$25');
  await expect(results).toContainText('$40');
  await button('Close').click();
  await button('Workspace menu').click();
  const file = page.waitForEvent('download');
  await button('Export').click();
  expect((await file).suggestedFilename()).toContain('.md');
});
