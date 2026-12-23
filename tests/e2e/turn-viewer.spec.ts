import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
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
const cases = [
  {
    id: 'galena-to-potosi',
    cards: 20,
    maps: 17,
    print: '[data-print-turns]',
    pages: 8,
  },
  {
    id: 'galena-to-field-of-dreams',
    cards: 19,
    maps: 19,
    print: 'button[data-print-route="inbound-1"][data-with-turn-maps]',
    pages: 12,
  },
  {
    id: 'farewell-dinner',
    cards: 17,
    maps: 16,
    print: 'button[data-print-route="outbound-direct"][data-with-turn-maps]',
    pages: 5,
  },
];
for (const c of cases) {
  test(`${c.id}: left-pane viewer is click-only and does not change PDF output`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/turn-maps/')) requests.push(request.url());
    });
    await page.goto(`${base}/tours/${c.id}/`);
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-loaded',
      'true',
    );
    const viewer = page.locator('.map-column [data-turn-viewer]');
    const toggle = viewer.locator('[data-toggle-turn-viewer]');
    const panel = viewer.locator('[data-turn-viewer-panel]');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toBeHidden();
    await expect(viewer.locator('img[src]')).toHaveCount(0);
    expect(requests).toEqual([]);
    await page.evaluate(() => {
      window.print = () => {
        document.body.dataset.printCalled = 'true';
      };
    });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(viewer).toHaveAttribute('data-state', 'ready');
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(viewer.locator('[data-screen-turn-card]:visible')).toHaveCount(
      c.cards,
    );
    await expect(viewer.locator('img:visible')).toHaveCount(c.maps);
    await expect(page.locator('.turn-card img[src]')).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
    const before = requests.length;
    await viewer.locator('select').focus();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.click();
    await expect(viewer).toHaveAttribute('data-state', 'ready');
    expect(requests.length).toBe(before);
    const box = await viewer.boundingBox(),
      left = await page.locator('.map-column').boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(left!.x + left!.width + 1);
    await page.locator(c.print).click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    await expect(viewer).toBeHidden();
    const pdf = await PDFDocument.load(
      await page.pdf({
        preferCSSPageSize: true,
        printBackground: true,
        path: `test-results/${c.id}-viewer-open.pdf`,
      }),
    );
    expect(pdf.getPageCount()).toBe(c.pages);
    await page.emulateMedia({ media: 'screen' });
    await expect(panel).toBeVisible();
  });
}
test('viewer follows the highlighted alternative on open and loads only the chosen route', async ({
  page,
}) => {
  await page.goto(`${base}/tours/galena-to-field-of-dreams/`);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.locator('[data-focus-route="inbound-2"]').click();
  const viewer = page.locator('[data-turn-viewer]');
  await viewer.locator('[data-toggle-turn-viewer]').click();
  await expect(viewer).toHaveAttribute('data-state', 'ready');
  await expect(viewer.locator('select')).toHaveValue('inbound-2');
  await expect(viewer.locator('[data-screen-turn-card]:visible')).toHaveCount(
    21,
  );
  await expect(
    viewer.locator('[data-screen-turn-route="outbound-1"] img[src]'),
  ).toHaveCount(0);
  await expect(viewer.locator('.turn-viewer-warning')).toContainText(
    'Approximate maneuver areas',
  );
  await viewer.locator('select').selectOption('outbound-2');
  await expect(viewer).toHaveAttribute('data-state', 'ready');
  await expect(viewer.locator('[data-screen-turn-card]:visible')).toHaveCount(
    18,
  );
  await expect(
    viewer.locator('[data-screen-turn-route="outbound-2"] img:visible').first(),
  ).toHaveAttribute('alt', /approximate maneuver area/);
  const link = viewer
    .locator('[data-screen-turn-route="outbound-2"] a')
    .first();
  expect(await link.getAttribute('href')).toMatch(
    new RegExp(`^${base}/turn-maps/galena-to-field-of-dreams/`),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test('failed viewer images can be retried without opening print', async ({
  page,
}) => {
  let fail = true;
  await page.route('**/turn-maps/galena-to-potosi/step-01.svg', (route) =>
    fail ? route.fulfill({ status: 404, body: 'Missing' }) : route.continue(),
  );
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  const viewer = page.locator('[data-turn-viewer]');
  await viewer.locator('[data-toggle-turn-viewer]').click();
  await expect(viewer).toHaveAttribute('data-state', 'error');
  await expect(viewer.locator('[data-retry-turn-viewer]')).toBeVisible();
  fail = false;
  await viewer.locator('[data-retry-turn-viewer]').click();
  await expect(viewer).toHaveAttribute('data-state', 'ready');
  await expect(viewer.locator('[data-screen-turn-card]:visible')).toHaveCount(
    20,
  );
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
});
test('the locations-only Welcome page does not invent a turn-map viewer', async ({
  page,
}) => {
  await page.goto(`${base}/tours/galena-basecamp/`);
  await expect(page.locator('[data-turn-viewer]')).toHaveCount(0);
});
