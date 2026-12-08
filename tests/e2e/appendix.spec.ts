import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { extractTurns } from '../../src/lib/turns';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const source = extractTurns(
  readFileSync('src/content/tours/galena-to-potosi.md', 'utf8'),
);

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );
});

test('turn maps append four complete card pages and compact printing still stays two pages', async ({
  page,
}) => {
  const externalDataRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('overpass'))
      externalDataRequests.push(request.url());
  });
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.turn-card')).toHaveCount(16);
  await expect(page.locator('.turn-card img[src]')).toHaveCount(0);
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.locator('[data-print-turns]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
    { timeout: 25000 },
  );
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.turn-appendix-page')).toHaveCount(4);
  await expect(page.locator('.turn-card img[src]')).toHaveCount(15);
  await expect(page.locator('.turn-map-unavailable')).toHaveCount(1);
  await expect(page.locator('[data-turn-card="step-12"]')).toContainText(
    'Turn location not supplied',
  );
  for (const step of source) {
    const card = page.locator(`[data-turn-card="${step.id}"]`);
    await expect(card).toBeVisible();
    await expect(card.locator('h3')).toHaveText(step.title);
    if (step.note)
      await expect(card.locator('.turn-card-note')).toHaveText(step.note);
  }
  const imagesReady = await page
    .locator('.turn-card img')
    .evaluateAll((nodes) =>
      nodes.every((node) => {
        const image = node as HTMLImageElement;
        return image.complete && image.naturalWidth > 0;
      }),
    );
  expect(imagesReady).toBe(true);
  const overflow = await page
    .locator('.turn-card-copy')
    .evaluateAll((nodes) =>
      nodes.some((node) => node.scrollHeight > node.clientHeight + 1),
    );
  expect(overflow).toBe(false);
  const pdf = await page.pdf({
    path: 'test-results/potosi-turn-maps.pdf',
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
  });
  const document = await PDFDocument.load(pdf);
  expect(document.getPageCount()).toBe(6);
  for (const pdfPage of document.getPages()) {
    expect(pdfPage.getWidth()).toBeCloseTo(792, 0);
    expect(pdfPage.getHeight()).toBeCloseTo(612, 0);
  }
  expect(externalDataRequests).toEqual([]);
  await page.emulateMedia({ media: 'screen' });
  await page.locator('[data-print]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-appendix',
    'false',
  );
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.turn-map-appendix')).toBeHidden();
  expect(
    (
      await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
    ).getPageCount(),
  ).toBe(2);
});

test('missing local close-ups prevent an incomplete print dialog', async ({
  page,
}) => {
  await page.route('**/turn-maps/**/step-01.svg', (route) =>
    route.fulfill({ status: 404, body: 'Missing' }),
  );
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  await page.locator('[data-print-turns]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'error',
  );
  await expect(page.locator('[data-status]')).toContainText(
    'local turn-map image could not load',
  );
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
  await expect(page.locator('[data-print-turns]')).toBeEnabled();
});
