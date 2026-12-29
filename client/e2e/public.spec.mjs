import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
const cases = {
  attention: [
    ['How many identical layers does the encoder have?', 3, '6 identical layers'],
    ['What optimizer did they use?', 7, 'Adam'],
    ['How many steps were the big models trained for?', 7, '300,000'],
    ['What color was the training computer?', 0, ''],
  ],
  bert: [
    ['What percentage of WordPiece tokens are masked?', 4, '15%'],
    ['How many words are in BooksCorpus?', 5, '800M'],
    ['How many TPU chips did the large model use?', 13, '64 TPU'],
    ['Who published the audiobook?', 0, ''],
  ],
  hubble: [
    ['When was Hubble launched?', 1, 'April 24, 1990'],
    ['How many orbits does Hubble complete per day?', 1, '15 orbits'],
    ['How long is Hubble?', 2, '43.5 feet'],
    ['How much does a ticket to Hubble cost?', 0, ''],
  ],
  git: [
    ['What does git status show?', 1, 'modified'],
    ['What does git diff --staged show?', 1, 'not yet committed'],
    ['How can I unstage a file?', 1, 'reset'],
    ['How much does GitHub Pro cost?', 0, ''],
  ],
  resnet: [
    ['What mini-batch size did they use with SGD?', 4, '256'],
    ['How many training images were used?', 4, '1.28 million'],
    ['What momentum did they use?', 4, '0.9'],
    ['What was the training budget in dollars?', 0, ''],
  ],
};
test.describe('Public documents', () => {
  test.skip(!process.env.FOLIO_PDF_DIR, 'Optional public fixtures. See docs/evaluation.md.');
  for (const [file, questions] of Object.entries(cases))
    test(file + ' passages and highlights', async ({ page }) => {
      test.setTimeout(95000);
      if (process.env.FOLIO_TUTOR)
        await page.addInitScript(() =>
          Object.defineProperty(globalThis, 'LanguageModel', { value: undefined, configurable: true }),
        );
      await page.goto('./');
      await page
        .locator('input[type=file]')
        .first()
        .setInputFiles(resolve(process.env.FOLIO_PDF_DIR, file + '.pdf'));
      const field = page.getByLabel('Ask about this PDF');
      for (const [q, number, text] of questions) {
        await field.fill(q);
        const n = await page.locator('article').count();
        await field.press('Enter');
        const turn = page.locator('article').nth(n);
        if (!number) {
          await expect(turn).toContainText('enough evidence');
          continue;
        }
        await expect(turn.locator('.claim').filter({ hasText: text }).first()).toBeVisible();
        if (file === 'resnet' && q.includes('training images'))
          await expect(turn).toContainText('50k training images');
        await turn
          .getByRole('button', { name: 'Page ' + number, exact: true })
          .first()
          .click();
        await expect(page.getByLabel('Page number')).toHaveValue(String(number));
        await expect(page.locator('.ink i').first()).toBeVisible({ timeout: 9000 });
      }
      await page.getByRole('button', { name: 'Explain', exact: true }).first().click();
      await expect(page.locator('.coach blockquote')).toContainText(questions[0][2]);
      if (process.env.FOLIO_TUTOR) {
        await page.getByRole('button', { name: 'Explain simply' }).click();
        await expect(page.locator('.coach mark')).toContainText(
          {
            attention: '6',
            bert: '15%',
            git: 'modified',
            hubble: 'April 24, 1990',
            resnet: '256',
          }[file],
          { timeout: 55000 },
        );
        await expect(page.locator('.draft')).toContainText(questions[0][2]);
      }
      await page.getByRole('button', { name: 'Close' }).click();
      await page.getByRole('button', { name: 'Study', exact: true }).click();
      await expect(page.locator('.study .fact').first()).toBeVisible();
    });
});
