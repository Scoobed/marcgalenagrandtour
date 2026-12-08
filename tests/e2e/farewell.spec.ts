import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const tour = `${base}/tours/farewell-dinner/`;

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

test('dinner links lead to distinct outbound choices and return with accurate map controls', async ({
  page,
}) => {
  await page.goto(`${base}/`);
  await page
    .getByRole('link', { name: 'View dinner routes ↗', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp('/tours/farewell-dinner/$'));
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.waypoint-marker')).toHaveCount(4);
  await expect(
    page.locator('[data-map] .leaflet-overlay-pane path'),
  ).toHaveCount(6);
  await expect(page.locator('.route-notice').first()).toContainText(
    'alternatives, not consecutive legs',
  );
  await expect(page.locator('[data-scenic-link]')).toHaveAttribute(
    'href',
    'https://www.google.com/maps/d/viewer?mid=1qUQjsQcCAXdG5ugl-oOeFZgZxnIDdCY',
  );
  await page.locator('[data-focus-route="outbound-direct"]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-active-route',
    'outbound-direct',
  );
  await expect(
    page.locator('[data-map] .leaflet-overlay-pane path'),
  ).toHaveCount(2);
  await expect(
    page.locator('[data-category="outbound-scenic"]'),
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.locator('[data-category="outbound-direct"]'),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-focus-route="outbound-scenic"]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-active-route',
    'outbound-scenic',
  );
  await page.locator('[data-focus-route="return"]').click();
  await expect(
    page.locator('[data-map] path[stroke="#28633d"]'),
  ).toHaveAttribute('stroke-dasharray', '9 6');
  await page.locator('[data-fit]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-active-route',
    'all',
  );
  await expect(
    page.locator('[data-map] .leaflet-overlay-pane path'),
  ).toHaveCount(6);
});

test('dinner prints both alternatives and the return with the right legend on two landscape pages', async ({
  page,
}) => {
  await page.goto(tour);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.locator('[data-focus-route="outbound-direct"]').click();
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.locator('[data-print]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
  );
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.route-focus').first()).toBeHidden();
  await expect(page.locator('.expanded-map-key')).toContainText(
    'Great River Road outbound',
  );
  await expect(page.locator('.expanded-map-key')).toContainText(
    'Direct outbound',
  );
  await expect(page.locator('.expanded-map-key')).toContainText(
    'Return to Galena',
  );
  await expect(
    page.locator('[data-print-map] .leaflet-overlay-pane path'),
  ).toHaveCount(6);
  await expect(
    page.locator('[data-print-map] path[stroke="#28633d"]'),
  ).toHaveAttribute('stroke-dasharray', '9 6');
  const pdf = await PDFDocument.load(
    await page.pdf({
      path: 'test-results/farewell-dinner.pdf',
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    }),
  );
  expect(pdf.getPageCount()).toBe(2);
  for (const page of pdf.getPages()) {
    expect(page.getWidth()).toBeCloseTo(792, 0);
    expect(page.getHeight()).toBeCloseTo(612, 0);
  }
});

test('dinner route options fit a mobile screen without horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(tour);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator('[data-focus-route]')).toHaveCount(3);
});
