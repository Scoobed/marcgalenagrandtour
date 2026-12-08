import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import type { SavedDirections } from '../../src/lib/directions';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const saved = JSON.parse(
  readFileSync('data/directions/farewell-dinner/manifest.json', 'utf8'),
) as SavedDirections;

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

for (const route of saved.routes) {
  test(`${route.category}: draft directions and print maps include only the selected route`, async ({
    page,
  }) => {
    const serviceCalls: string[] = [];
    page.on('request', (request) => {
      if (/overpass|\/match\/v1\//.test(request.url()))
        serviceCalls.push(request.url());
    });
    await page.goto(`${base}/tours/farewell-dinner/`);
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-loaded',
      'true',
    );
    await expect(page.locator('.generated-route')).toHaveCount(3);
    await expect(page.locator('.directions-review-notice')).toContainText(
      'DRAFT',
    );
    const section = page.locator(`[data-direction-route="${route.category}"]`);
    await expect(section.locator('.turn-list > li')).toHaveCount(
      route.steps.length,
    );
    if (route.category === 'outbound-scenic')
      await expect(section.locator('.direction-gap')).toContainText(
        'MANUAL INSTRUCTIONS REQUIRED',
      );
    await page.evaluate(() => {
      window.print = () => {};
    });
    await page
      .locator(
        `button[data-print-route="${route.category}"]:not([data-with-turn-maps])`,
      )
      .click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-route',
      route.category,
    );
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.print-route-context')).toContainText(
      'Thursday, May 20, 2027',
    );
    await expect(page.locator('.print-route-context')).toBeVisible();
    for (const other of saved.routes) {
      const candidate = page.locator(
        `[data-direction-route="${other.category}"]`,
      );
      if (other.category === route.category)
        await expect(candidate).toBeVisible();
      else await expect(candidate).toBeHidden();
    }
    await expect(
      page.locator('[data-print-map] .leaflet-overlay-pane path'),
    ).toHaveCount(2);
    await expect(page.locator('[data-print-map-title]')).toContainText(
      route.label,
    );
    await expect(page.locator('[data-print-map-title]')).toContainText('DRAFT');
    const compact = await PDFDocument.load(
      await page.pdf({
        path: `test-results/dinner-${route.category}-directions.pdf`,
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
      }),
    );
    expect(compact.getPageCount()).toBe(2);
    await page.emulateMedia({ media: 'screen' });
    await page
      .locator(
        `button[data-print-route="${route.category}"][data-with-turn-maps]`,
      )
      .click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    const appendices = Math.ceil(route.steps.length / 4);
    await expect(page.locator('.turn-appendix-page:visible')).toHaveCount(
      appendices,
    );
    await expect(page.locator('.turn-card:visible')).toHaveCount(
      route.steps.length,
    );
    await expect(page.locator('.turn-card img:visible')).toHaveCount(
      route.steps.filter((step) => step.coordinate).length,
    );
    const overflow = await page
      .locator('.turn-card-copy:visible')
      .evaluateAll((nodes) =>
        nodes.some((node) => node.scrollHeight > node.clientHeight + 1),
      );
    expect(overflow).toBe(false);
    for (const footer of await page
      .locator('.turn-appendix-page:visible .turn-appendix-footer')
      .all())
      await expect(footer).toContainText('DRAFT');
    const packet = await PDFDocument.load(
      await page.pdf({
        path: `test-results/dinner-${route.category}-turns.pdf`,
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
      }),
    );
    expect(packet.getPageCount()).toBe(2 + appendices);
    for (const page of packet.getPages()) {
      expect(page.getWidth()).toBeCloseTo(792, 0);
      expect(page.getHeight()).toBeCloseTo(612, 0);
    }
    await page.emulateMedia({ media: 'screen' });
    await page.locator('[data-print]').click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
      { timeout: 25000 },
    );
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.generated-directions')).toBeHidden();
    await expect(page.locator('.turn-map-appendix')).toBeHidden();
    await expect(
      page.locator('[data-print-map] .leaflet-overlay-pane path'),
    ).toHaveCount(6);
    expect(
      (
        await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
      ).getPageCount(),
    ).toBe(2);
    expect(serviceCalls).toEqual([]);
  });
}
