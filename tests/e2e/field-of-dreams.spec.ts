import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const url = `${base}/tours/galena-to-field-of-dreams/`;
const ids = [
  'outbound-1',
  'outbound-2',
  'outbound-3',
  'inbound-1',
  'inbound-2',
  'inbound-3',
];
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

test('new home and schedule links lead to all six accurately labeled alternatives', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${base}/`);
  await expect(
    page.locator('.tour-card').filter({ hasText: 'Galena to Field of Dreams' }),
  ).toHaveCount(1);
  await page
    .getByRole('link', { name: 'View Field of Dreams routes ↗', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${url}$`));
  await expect(page.locator('h1')).toHaveText('Galena to Field of Dreams');
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.waypoint-marker')).toHaveCount(24);
  await expect(
    page.locator('[data-map] .leaflet-overlay-pane path'),
  ).toHaveCount(12);
  await expect(page.locator('[data-focus-route]')).toHaveCount(6);
  await expect(page.locator('button[data-print-route]')).toHaveCount(18);
  await expect(page.locator('[data-route-option="inbound-2"]')).toContainText(
    '110 11th St NE, Dyersville',
  );
  await expect(page.locator('[data-route-option="inbound-3"]')).toContainText(
    'NOT at Field of Dreams',
  );
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-route',
    `${base}/routes/galena-to-field-of-dreams.kml`,
  );
  await expect(page.locator('a[download]')).toHaveAttribute(
    'href',
    `${base}/routes/galena-to-field-of-dreams.kml`,
  );
  for (const id of ids) {
    await page.locator(`[data-focus-route="${id}"]`).click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-active-route',
      id,
    );
    await expect(
      page.locator('[data-map] .leaflet-overlay-pane path'),
    ).toHaveCount(2);
    await expect(page.locator(`[data-category="${id}"]`)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await page.locator('[data-fit]').click();
  await expect(
    page.locator('[data-map] .leaflet-overlay-pane path'),
  ).toHaveCount(12);
  expect(errors).toEqual([]);
});

test('each route prints one map and overview printing restores all six saved lines', async ({
  page,
}) => {
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {};
  });
  for (const id of ids) {
    await page.emulateMedia({ media: 'screen' });
    await page
      .locator(`button[data-print-route="${id}"]:not([data-with-directions])`)
      .click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.tour-heading')).toBeHidden();
    await expect(page.locator('.tour-split')).toBeHidden();
    await expect(
      page.locator('[data-print-map] .leaflet-overlay-pane path'),
    ).toHaveCount(2);
    for (const other of ids)
      if (other !== id)
        await expect(
          page.locator(`[data-key-category="${other}"]`),
        ).toBeHidden();
    await expect(page.locator('[data-print-map-title]')).not.toContainText(
      'DRAFT',
    );
    await expect(page.locator('[data-print-map-context]')).toContainText(
      'Use the supplied written directions',
    );
    if (id === 'inbound-2')
      await expect(page.locator('[data-print-map-note]')).toContainText(
        '110 11th St NE, Dyersville',
      );
    const pdf = await PDFDocument.load(
      await page.pdf({
        path: `test-results/field-${id}.pdf`,
        preferCSSPageSize: true,
        printBackground: true,
      }),
    );
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(792, 0);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(612, 0);
  }
  await page.emulateMedia({ media: 'screen' });
  await page.locator('[data-focus-route="inbound-3"]').click();
  await page.locator('[data-print]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
    { timeout: 25000 },
  );
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.tour-split')).toBeVisible();
  await expect(
    page.locator('[data-print-map] .leaflet-overlay-pane path'),
  ).toHaveCount(12);
  for (const id of ids)
    await expect(page.locator(`[data-key-category="${id}"]`)).toBeVisible();
  await expect(page.locator('[data-print-map-note]')).toContainText(
    'all six saved alternatives',
  );
  const pdf = await PDFDocument.load(
    await page.pdf({
      path: 'test-results/field-overview.pdf',
      preferCSSPageSize: true,
      printBackground: true,
    }),
  );
  expect(pdf.getPageCount()).toBe(2);
});

test('Field of Dreams options fit mobile screens and remain readable without JavaScript', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const fallback = await context.newPage();
    await fallback.goto(new URL(url, page.url()).href);
    await expect(fallback.locator('[data-route-option]')).toHaveCount(6);
    await expect(
      fallback.locator('[data-route-option="inbound-2"]'),
    ).toContainText('NOT at the movie site');
    await expect(fallback.locator('a[download]')).toBeVisible();
    await expect(fallback.locator('[data-focus-route]').first()).toBeHidden();
  } finally {
    await context.close();
  }
});
