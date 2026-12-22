import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const url = `${base}/tours/galena-to-field-of-dreams/`;
const routes = [
  ['outbound-1', 19],
  ['outbound-2', 18],
  ['outbound-3', 14],
  ['inbound-1', 36],
  ['inbound-2', 21],
  ['inbound-3', 7],
] as const;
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

for (const [id, count] of routes) {
  test(`${id}: provided directions and approximate turn maps print without other alternatives`, async ({
    page,
  }) => {
    const services: string[] = [];
    page.on('request', (request) => {
      if (/overpass|\/match\/v1\//.test(request.url()))
        services.push(request.url());
    });
    await page.goto(url);
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-loaded',
      'true',
    );
    await expect(page.locator('.provided-route')).toHaveCount(6);
    await expect(
      page.locator('.provided-directions > .directions-review-notice'),
    ).toContainText('MAP LOCATIONS ARE APPROXIMATE');
    const section = page.locator(`[data-direction-route="${id}"]`);
    await expect(section.locator('.turn-list > li')).toHaveCount(count);
    await expect(page.locator('.turn-card img[src]')).toHaveCount(0);
    await page.evaluate(() => {
      window.print = () => {};
    });
    await section
      .locator('button[data-with-directions]:not([data-with-turn-maps])')
      .click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    await expect(section).toBeVisible();
    await expect(page.locator('.provided-route:visible')).toHaveCount(1);
    await expect(
      page.locator('.provided-route:visible .turn-list > li'),
    ).toHaveCount(count);
    await expect(page.locator('.field-route-options')).toBeHidden();
    await expect(page.locator('.turn-map-appendix')).toBeHidden();
    await expect(
      page.locator('[data-print-map] .leaflet-overlay-pane path'),
    ).toHaveCount(2);
    const compact = await PDFDocument.load(
      await page.pdf({
        path: `test-results/field-${id}-directions.pdf`,
        preferCSSPageSize: true,
        printBackground: true,
      }),
    );
    expect(compact.getPageCount()).toBeGreaterThanOrEqual(2);
    await page.emulateMedia({ media: 'screen' });
    await section.locator('button[data-with-turn-maps]').click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.turn-card:visible')).toHaveCount(count);
    await expect(page.locator('.turn-card img:visible')).toHaveCount(count);
    await expect(page.locator('.turn-appendix-page:visible')).toHaveCount(
      Math.ceil(count / 4),
    );
    for (const footer of await page
      .locator('.turn-appendix-page:visible .turn-appendix-footer')
      .all())
      await expect(footer).toContainText('approximate maneuver area');
    for (const image of await page.locator('.turn-card img:visible').all())
      await expect(image).toHaveAttribute('alt', /approximate maneuver area/);
    expect(
      await page
        .locator('.turn-card-copy:visible')
        .evaluateAll((nodes) =>
          nodes.some((node) => node.scrollHeight > node.clientHeight + 1),
        ),
    ).toBe(false);
    const packet = await PDFDocument.load(
      await page.pdf({
        path: `test-results/field-${id}-turns.pdf`,
        preferCSSPageSize: true,
        printBackground: true,
      }),
    );
    expect(packet.getPageCount()).toBe(
      compact.getPageCount() + Math.ceil(count / 4),
    );
    for (const p of packet.getPages()) {
      expect(p.getWidth()).toBeCloseTo(792, 0);
      expect(p.getHeight()).toBeCloseTo(612, 0);
    }
    if (id === 'inbound-1') {
      await expect(section).toContainText('ROUTE CORRECTION');
      await expect(
        section
          .locator('.turn-step strong')
          .filter({ hasText: 'Make a U-turn' }),
      ).toHaveCount(0);
    }
    await page.emulateMedia({ media: 'screen' });
    await page.locator('[data-print]').click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.provided-directions')).toBeHidden();
    await expect(page.locator('.turn-map-appendix')).toBeHidden();
    expect(
      (
        await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
      ).getPageCount(),
    ).toBe(2);
    expect(services).toEqual([]);
  });
}

test('missing approximate map blocks the selected turn-map packet', async ({
  page,
}) => {
  await page.route(
    '**/turn-maps/galena-to-field-of-dreams/step-01.svg',
    (route) => route.fulfill({ status: 404, body: 'Missing' }),
  );
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  await page
    .locator('[data-direction-route="outbound-1"] [data-with-turn-maps]')
    .click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'error',
  );
  await expect(page.locator('[data-status]')).toContainText(
    'local turn-map image could not load',
  );
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
});
