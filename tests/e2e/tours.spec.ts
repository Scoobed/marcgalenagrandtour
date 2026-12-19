import { expect, test } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const tour = `${base}/tours/galena-basecamp/`;
const potosiTitle = 'An Independent Tour Thru Wisconsin Farmland to Potosi';
const origin = `http://127.0.0.1:${process.env.TEST_PORT ?? '4321'}`;

test.beforeEach(async ({ page }) => {
  if (process.env.LIVE_MAP_TILES === '1') return;
  // Deterministic tests without consuming community tile-server capacity.
  await page.route(
    /https:\/\/.*(?:tile\.openstreetmap\.org|tile\.opentopomap\.org|basemaps\.cartocdn\.com)\//,
    (route) =>
      route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=',
          'base64',
        ),
      }),
  );
});

test('Potosi prints directions, visitor details, and map on three US Letter landscape pages', async ({
  page,
}) => {
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(potosiTitle);
  await expect(page.locator('.lunch-note')).toContainText(
    '209 S Main St, Potosi, WI.',
  );
  await expect(page.locator('.lunch-note')).toContainText(
    '$10 general / $8 seniors',
  );
  await expect(page.locator('.lunch-note')).toContainText(
    'Both list free admission',
  );
  await expect(page.locator('.lunch-note')).toContainText(
    'Brewery tours are available Saturdays only',
  );
  await expect(page.locator('.route-notice').first()).toContainText(
    'handout: right; KML note: left',
  );
  await expect(page.locator('.outbound-leg')).toContainText(
    'Veer right onto Banfield Rd',
  );
  await expect(page.locator('.outbound-leg')).toContainText(
    'River Lane Rd · 4.7 mi',
  );
  await expect(page.locator('.outbound-leg')).not.toContainText(
    'Left on WI-133',
  );
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.getByRole('button', { name: 'CLUB SIGN!', exact: true }).click();
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.locator('[data-print]').click();
  await expect(page.locator('.expanded-print-map')).toHaveAttribute(
    'data-ready',
    'true',
    { timeout: 25000 },
  );
  const routeFit = await page.locator('[data-print-map]').evaluate((canvas) => {
    const frame = canvas.getBoundingClientRect();
    const paths = Array.from(
      canvas.querySelectorAll('.leaflet-overlay-pane path'),
    ).map((path) => path.getBoundingClientRect());
    const top = Math.min(...paths.map((path) => path.top));
    const bottom = Math.max(...paths.map((path) => path.bottom));
    return {
      fill: (bottom - top) / frame.height,
      top: top - frame.top,
      bottom: frame.bottom - bottom,
    };
  });
  expect(routeFit.fill).toBeGreaterThan(0.85);
  expect(routeFit.top).toBeGreaterThanOrEqual(8);
  expect(routeFit.bottom).toBeGreaterThanOrEqual(8);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-map]')).toBeHidden();
  await expect(page.locator('.print-overview')).toBeVisible();
  await expect(page.locator('.print-qr svg')).toBeVisible();
  await expect(page.locator('.print-route-image')).toBeVisible();
  await expect(page.locator('.expanded-print-map h2')).toContainText(
    potosiTitle,
  );
  expect(
    await page
      .locator('.potosi-visit p')
      .first()
      .evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize)),
  ).toBeGreaterThanOrEqual(14.5);
  for (const step of await page.locator('.route-leg li').all())
    await expect(step).toBeVisible();
  const pdf = await page.pdf({
    path: 'test-results/potosi-letter-landscape.pdf',
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
    scale: 1,
  });
  const document = await PDFDocument.load(pdf);
  expect(document.getPageCount()).toBe(3);
  await expect(page.locator('.expanded-print-map')).toBeVisible();
  await expect(page.locator('[data-print-map]')).toBeVisible();
  await expect(
    page.locator('[data-print-map] .leaflet-control-attribution'),
  ).toBeVisible();
  expect(
    await page.locator('[data-print-map] img.leaflet-tile-loaded').count(),
  ).toBeGreaterThan(0);
  expect(
    await page
      .locator('[data-print-map]')
      .evaluate((node) => node.getBoundingClientRect().width),
  ).toBeGreaterThan(900);
  for (const pdfPage of document.getPages()) {
    expect(pdfPage.getWidth()).toBeCloseTo(792, 0);
    expect(pdfPage.getHeight()).toBeCloseTo(612, 0);
  }
  const size = document.getPage(0).getSize();
  expect(size.width).toBeCloseTo(792, 0);
  expect(size.height).toBeCloseTo(612, 0);
  const rows = await page
    .locator('.route-leg li')
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().height),
    );
  expect(rows.every((height) => height > 0)).toBe(true);
});

test('Galena prints four pages including both annotated arrival pictures', async ({
  page,
}) => {
  await page.goto(tour);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.locator('[data-print]').click();
  await expect(page.locator('.expanded-print-map')).toHaveAttribute(
    'data-ready',
    'true',
    { timeout: 25000 },
  );
  await expect(page.locator('[data-print-map] .print-waypoint')).toHaveCount(6);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.expanded-print-map h2')).toContainText(
    'Locations map',
  );
  const pdf = await page.pdf({
    path: 'test-results/galena-letter-landscape.pdf',
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
  });
  const document = await PDFDocument.load(pdf);
  expect(document.getPageCount()).toBe(4);
  for (const pdfPage of document.getPages()) {
    expect(pdfPage.getWidth()).toBeCloseTo(792, 0);
    expect(pdfPage.getHeight()).toBeCloseTo(612, 0);
  }
});

test('collection automatically lists all tours', async ({ page }) => {
  await page.goto(`${base}/`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute(
    'content',
    'en_US',
  );
  await expect(
    page.getByRole('heading', {
      name: 'The Galena Guardian - Touring Gazette',
    }),
  ).toBeVisible();
  const brand = page.locator('.site-header .brand');
  await expect(brand.locator('.brand-mark')).toHaveText('G');
  await expect(brand.locator('.brand-title')).toHaveText(
    '"A" Grandt Tour of Galena',
  );
  await expect(brand.locator('small')).toHaveText(
    '2027 National Tour and Membership Meet',
  );
  await expect(brand).toHaveAccessibleName(
    '"A" Grant Tour of Galena — 2027 National Tour and Membership Meet',
  );
  await expect(brand.locator('.brand-crossout')).toHaveText('d');
  await expect(brand.locator('.brand-crossout')).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );
  await expect(page.locator('.program-list > li')).toHaveCount(5);
  await expect(page.locator('.program-activities > li')).toHaveCount(25);
  await expect(
    page.getByRole('heading', {
      name: '2027 National Driving and Membership Meet',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/2027 National Driving and Membership Meet/);
  await expect(page.locator('.program-list > li').first()).toContainText(
    '12 PM–6 PM',
  );
  await expect(page.locator('.program-list > li').nth(2)).toContainText(
    '7:30 AM',
  );
  await expect(page.locator('.program-list > li').nth(4)).toContainText(
    '6 PM–8:30 PM',
  );
  await expect(page.locator('main')).not.toContainText('December 1, 2026');
  await expect(page.locator('main')).not.toContainText('Old Business');
  await expect(page.locator('.event-poster img')).toBeVisible();
  expect(
    await page
      .locator('.event-poster img')
      .evaluate((image) => (image as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  await page.screenshot({
    path: 'test-results/home-desktop.png',
    fullPage: true,
  });
  const tourCount = readdirSync('src/content/tours', {
    recursive: true,
  }).filter((file) => String(file).endsWith('.md')).length;
  await expect(page.locator('.tour-card')).toHaveCount(tourCount);
  await expect(
    page.locator('.tour-card').filter({ hasText: potosiTitle }),
  ).toHaveCount(1);
  await page.getByRole('link', { name: /Welcome to Galena/ }).click();
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
});

test('six KML markers, category toggles, keyboard turn selection, popups and links', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(tour);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.waypoint-marker')).toHaveCount(6);
  await page.screenshot({
    path: 'test-results/tour-desktop.png',
    fullPage: true,
  });
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(0);
  await page.getByRole('button', { name: 'Other Hotels' }).click();
  await expect(page.locator('.waypoint-marker')).toHaveCount(4);
  await expect(
    page.getByRole('button', { name: 'Other Hotels' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Other Hotels' }).click();
  await expect(page.locator('.waypoint-marker')).toHaveCount(6);
  const turn = page.locator('[data-turn]').first();
  await expect(turn).toHaveClass(/turn-step/);
  await turn.focus();
  await page.keyboard.press('Enter');
  await expect(turn).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('.leaflet-popup-content')).toContainText(
    'DeSoto House Hotel',
  );
  const google = new URL(
    (await page
      .getByRole('link', { name: 'Google Maps ↗', exact: true })
      .getAttribute('href'))!,
  );
  expect(google.searchParams.get('destination')).toBe('42.4123805,-90.4281869');
  await expect(page.locator('[data-fit]')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('Potosi preserves the scenic tour and warns about direct GPS shortcuts', async ({
  page,
}) => {
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('.waypoint-marker')).toHaveCount(22);
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(6);
  await expect(page.locator('.route-notice').first()).toContainText(
    'CLUB SIGN!',
  );
  await expect(page.locator('[data-scenic-link]')).toHaveAttribute(
    'href',
    'https://www.google.com/maps/d/viewer?mid=1bf048lUM-oMMF1JI-GHd-OStpfyVhhI',
  );
  await expect(page.locator('.navigation-box')).toContainText(
    'shorter or faster route',
  );
  await expect(page.locator('.outbound-leg li')).toHaveCount(13);
  await expect(page.locator('.return-leg li')).toHaveCount(7);
  await page
    .getByRole('button', { name: 'Outbound route', exact: true })
    .click();
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(2);
  await page
    .getByRole('button', { name: 'Outbound route', exact: true })
    .click();
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(6);
  await page.locator('.outbound-leg [data-turn]').nth(3).click();
  await expect(page.locator('.leaflet-popup-content')).toContainText(
    'CLUB SIGN!',
  );
});

test('mobile stacks the map and directions without horizontal overflow', async ({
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
  const map = await page.locator('[data-map]').boundingBox();
  const directions = await page.locator('.directions').boundingBox();
  expect(directions!.y).toBeGreaterThan(map!.y + map!.height);
  await page.screenshot({
    path: 'test-results/tour-mobile.png',
    fullPage: true,
  });
  await page.goto(`${base}/`);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const logo = await page.locator('.brand-mark').boundingBox();
  expect(logo).not.toBeNull();
  expect(logo!.width).toBeCloseTo(logo!.height, 0);
  await page.screenshot({
    path: 'test-results/home-mobile.png',
    fullPage: true,
  });
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.locator('.outbound-leg li')).toHaveCount(13);
  await expect(page.locator('.potosi-visit')).toContainText(
    'National Brewery Museum',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test('print hides interactive map but keeps every direction and legend item', async ({
  page,
}) => {
  await page.goto(tour);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-map]')).toBeHidden();
  await expect(page.locator('.tour-toolbar')).toBeHidden();
  await expect(page.locator('.map-key')).toBeVisible();
  await expect(page.locator('[data-turn]')).toHaveCount(6);
  for (const button of await page.locator('[data-turn]').all())
    await expect(button).toBeVisible();
});

test('failed KML requests leave directions readable', async ({ page }) => {
  await page.route('**/routes/galena-basecamp.kml', (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  await page.goto(tour);
  await expect(page.locator('[data-status]')).toContainText('HTTP 404');
  await expect(page.locator('[data-turn]')).toHaveCount(6);
});

test('directions and downloads work without JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${origin}${tour}`);
  await expect(page.locator('[data-turn]')).toHaveCount(6);
  await expect(page.locator('noscript p')).toBeVisible();
  expect(
    await page.locator('noscript p').evaluate((node) => node.textContent),
  ).toContain('Enable JavaScript');
  await expect(
    page.getByRole('link', { name: 'Download KML' }),
  ).toHaveAttribute('href', `${base}/routes/galena-basecamp.kml`);
  await context.close();
});

test('print waits for OpenStreetMap and reports unavailable tiles instead of printing a blank map', async ({
  page,
}) => {
  await page.goto(`${base}/tours/galena-to-potosi/`);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.abort(),
  );
  await page.locator('[data-print]').click();
  await expect(page.locator('[data-status]')).toContainText(
    'OpenStreetMap print tiles could not load',
  );
  await expect(page.locator('[data-print]')).toBeEnabled();
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
  await expect(page.locator('.expanded-print-map')).toHaveAttribute(
    'data-ready',
    'false',
  );
});
