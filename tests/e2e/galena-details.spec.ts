import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
const base = process.env.TEST_BASE_PATH?.replace(/\/$/, '') ?? '';
const url = `${base}/tours/galena-basecamp/`;
const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=',
  'base64',
);
test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tile }),
  );
});

test('locations sheet loads on screen with its insets and reuses the same one-page print map', async ({
  page,
}) => {
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  const preview = page.locator('[data-map-sheet-preview]');
  await expect(preview).toHaveCount(1);
  await expect(page.locator('[data-print-map].leaflet-container')).toHaveCount(
    0,
  );
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  await page.locator('a[href="#locations-map-sheet"]').click();
  await expect(preview).toHaveAttribute('data-state', 'ready', {
    timeout: 25000,
  });
  await expect(preview.locator('[data-print-map-title]')).toBeVisible();
  await expect(preview.locator('[data-print-map-title]')).toContainText(
    'Welcome to Galena',
  );
  await expect(preview.locator('[data-print-inset]')).toHaveCount(2);
  await expect(preview.locator('[data-print-map] .print-waypoint')).toHaveCount(
    6,
  );
  for (const name of ['Host Hotel', 'Registration', 'Trailer Parking'])
    await expect(
      preview.locator('[data-print-map] .print-callout-layer'),
    ).toContainText(name);
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
  await expect(preview.locator('.map-sheet-viewport')).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await page.locator('button[data-print-map-only]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
  );
  await page.emulateMedia({ media: 'print' });
  await expect(preview.locator('.map-sheet-intro')).toBeHidden();
  expect(
    (
      await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
    ).getPageCount(),
  ).toBe(1);
  await page.emulateMedia({ media: 'screen' });
  await expect(preview.locator('[data-print-map-title]')).toBeVisible();
  await expect(
    preview.locator('[data-print-map] .print-location-callout'),
  ).toHaveCount(3);
  await expect(
    preview.locator('[data-print-inset="downtown"] .print-location-callout'),
  ).toHaveCount(3);
});

test('locations sheet scrolls within a mobile page without shrinking labels or overflowing the document', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  const preview = page.locator('[data-map-sheet-preview]');
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toHaveAttribute('data-state', 'ready', {
    timeout: 25000,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const viewport = preview.locator('.map-sheet-viewport');
  expect(
    await viewport.evaluate((node) => node.scrollWidth > node.clientWidth),
  ).toBe(true);
  expect(
    await preview
      .locator('.expanded-print-map')
      .evaluate((node) => node.getBoundingClientRect().width),
  ).toBeCloseTo(998.4, 0);
  await viewport.focus();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(() => viewport.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test('a visible locations-sheet failure can be retried without opening print or duplicating maps', async ({
  page,
}) => {
  let fail = true;
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    if (fail && /\/15\//.test(route.request().url())) return route.abort();
    return route.fulfill({ contentType: 'image/png', body: tile });
  });
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  const preview = page.locator('[data-map-sheet-preview]');
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toHaveAttribute('data-state', 'error', {
    timeout: 25000,
  });
  await expect(preview.locator('[data-map-sheet-status]')).toContainText(
    'detail map',
  );
  await expect(preview.locator('[data-retry-map-sheet]')).toBeVisible();
  fail = false;
  await preview.locator('[data-retry-map-sheet]').click();
  await expect(preview).toHaveAttribute('data-state', 'ready', {
    timeout: 25000,
  });
  await expect(preview.locator('[data-retry-map-sheet]')).toBeHidden();
  await expect(preview.locator('.leaflet-container')).toHaveCount(3);
  await expect(
    preview.locator('[data-print-map] .print-location-callout'),
  ).toHaveCount(3);
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
});

test('original annotated pictures load at full resolution and fit mobile screens', async ({
  page,
}) => {
  await page.goto(url);
  const figures = page.locator('.reference-image-page');
  await expect(figures).toHaveCount(2);
  const dimensions = [
    [1164, 734],
    [952, 642],
  ];
  for (const [index, size] of dimensions.entries()) {
    const figure = figures.nth(index);
    const image = figure.locator('img');
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate((node: HTMLImageElement) => [
          node.naturalWidth,
          node.naturalHeight,
        ]),
      )
      .toEqual(size);
    await expect(figure.locator('a')).toHaveAttribute(
      'href',
      (await image.getAttribute('src'))!,
    );
    expect(await image.getAttribute('src')).toMatch(
      new RegExp(`^${base}/images/`),
    );
    await expect(image).toHaveAttribute('alt', /Annotated satellite map/);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const image of await figures.locator('img').all()) {
    const box = await image.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
});

test('full print waits for both pictures before opening the print dialog', async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/images/galena-*-annotated.png', async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-loaded',
      'true',
    );
    await page.evaluate(() => {
      window.print = () => {
        document.body.dataset.printCalled = 'true';
      };
    });
    await page.locator('[data-print]').click();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'loading',
    );
    await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
    release();
    await expect(page.locator('tour-map')).toHaveAttribute(
      'data-print-state',
      'ready',
    );
    await expect(page.locator('body')).toHaveAttribute(
      'data-print-called',
      'true',
    );
    for (const image of await page.locator('[data-reference-image]').all())
      expect(
        await image.evaluate(
          (node: HTMLImageElement) => node.complete && node.naturalWidth > 0,
        ),
      ).toBe(true);
  } finally {
    release();
  }
});

test('missing annotated pictures block the full guide but not the map-only sheet', async ({
  page,
}) => {
  await page.route('**/images/galena-*-annotated.png', (route) =>
    route.abort(),
  );
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  await page.locator('[data-print]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'error',
  );
  await expect(page.locator('[data-status]')).toContainText(
    'annotated arrival picture',
  );
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
  await expect(page.locator('[data-print]')).toBeEnabled();
  await page.locator('button[data-print-map-only]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
  );
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.reference-images')).toBeHidden();
  expect(
    (
      await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
    ).getPageCount(),
  ).toBe(1);
});

test('Galena composite map fits one sheet with two details and unclipped priority callouts', async ({
  page,
}) => {
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await expect(page.locator('[data-map] .event-location-tooltip')).toHaveCount(
    3,
  );
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.locator('button[data-print-map-only]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
    { timeout: 25000 },
  );
  await expect(
    page.locator('[data-print-inset][data-ready="true"]'),
  ).toHaveCount(2);
  await expect(
    page.locator('[data-print-inset="lodging"] .print-inset-marker'),
  ).toHaveCount(3);
  await expect(
    page.locator('[data-print-inset="downtown"] .print-inset-marker'),
  ).toHaveCount(3);
  await expect(page.locator('[data-print-map] .print-waypoint')).toHaveCount(6);
  await expect(
    page.locator('[data-print-map] .print-detail-extent'),
  ).toHaveCount(2);
  await expect(
    page.locator('[data-print-map] .print-location-callout'),
  ).toHaveCount(3);
  await expect(
    page.locator('[data-print-inset="downtown"] .print-location-callout'),
  ).toHaveCount(3);
  await expect(
    page.locator('[data-print-inset="lodging"] .print-inset-location-label'),
  ).toHaveCount(3);
  for (const street of ['230 S Main St', '725 Park Ave', '1811 Field St']) {
    await expect(
      page.locator('[data-print-map] .print-callout-layer'),
    ).toContainText(street);
    await expect(
      page.locator('[data-print-inset="downtown"] .print-callout-layer'),
    ).toContainText(street);
  }
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.tour-heading')).toBeHidden();
  const layoutErrors = await page
    .locator('.print-map-wrapper')
    .evaluate((wrapper) => {
      const failures: string[] = [];
      const frame = wrapper.getBoundingClientRect();
      const panels = Array.from(
        wrapper.querySelectorAll<HTMLElement>('[data-print-inset]'),
      ).map((node) => node.getBoundingClientRect());
      const overlap = (a: DOMRect, b: DOMRect) =>
        a.left < b.right &&
        a.right > b.left &&
        a.top < b.bottom &&
        a.bottom > b.top;
      const inside = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - 1 &&
        a.top >= b.top - 1 &&
        a.right <= b.right + 1 &&
        a.bottom <= b.bottom + 1;
      for (const panel of panels)
        if (!inside(panel, frame)) failures.push('Inset outside map');
      const boxes = Array.from(
        wrapper.querySelectorAll<HTMLElement>(
          '[data-print-map] .print-location-callout',
        ),
      ).map((node) => node.getBoundingClientRect());
      for (const [index, box] of boxes.entries()) {
        if (!inside(box, frame)) failures.push('Overview callout outside map');
        if (panels.some((panel) => overlap(box, panel)))
          failures.push('Callout covers inset');
        if (boxes.slice(index + 1).some((other) => overlap(box, other)))
          failures.push('Overview callout overlap');
      }
      for (const node of wrapper.querySelectorAll<HTMLElement>(
        '[data-print-map] .print-waypoint',
      )) {
        if (
          panels.some((panel) => overlap(node.getBoundingClientRect(), panel))
        )
          failures.push('Overview marker covered by inset');
      }
      for (const canvas of wrapper.querySelectorAll<HTMLElement>(
        '[data-print-inset-canvas]',
      )) {
        const bounds = canvas.getBoundingClientRect();
        const labels = Array.from(
          canvas.querySelectorAll<HTMLElement>('.print-location-callout'),
        );
        for (const [index, node] of labels.entries()) {
          const box = node.getBoundingClientRect();
          if (!inside(box, bounds)) failures.push('Detail callout clipped');
          if (node.scrollHeight > node.clientHeight + 1)
            failures.push('Callout text overflow');
          if (
            labels
              .slice(index + 1)
              .some((other) => overlap(box, other.getBoundingClientRect()))
          )
            failures.push('Detail callout overlap');
        }
      }
      return failures;
    });
  expect(layoutErrors).toEqual([]);
  for (const map of await page
    .locator('[data-print-map], [data-print-inset-canvas]')
    .all()) {
    await expect(map.locator('.leaflet-control-attribution')).toBeVisible();
    expect(
      await map.locator('img.leaflet-tile-loaded').count(),
    ).toBeGreaterThan(0);
  }
  const mapPDF = await PDFDocument.load(
    await page.pdf({
      path: 'test-results/galena-composite-map.pdf',
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    }),
  );
  expect(mapPDF.getPageCount()).toBe(1);
  expect(mapPDF.getPage(0).getWidth()).toBeCloseTo(792, 0);
  expect(mapPDF.getPage(0).getHeight()).toBeCloseTo(612, 0);
  await page.emulateMedia({ media: 'screen' });
  await page.locator('[data-print]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
  );
  await page.emulateMedia({ media: 'print' });
  expect(
    (
      await PDFDocument.load(await page.pdf({ preferCSSPageSize: true }))
    ).getPageCount(),
  ).toBe(4);
});

test('a failed detail map blocks printing and retry does not duplicate maps or callouts', async ({
  page,
}) => {
  let failDetails = true;
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    if (failDetails && /\/15\//.test(route.request().url()))
      return route.abort();
    return route.fulfill({ contentType: 'image/png', body: tile });
  });
  await page.goto(url);
  await expect(page.locator('tour-map')).toHaveAttribute('data-loaded', 'true');
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = 'true';
    };
  });
  await page.locator('button[data-print-map-only]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'error',
  );
  await expect(page.locator('[data-status]')).toContainText('detail map');
  await expect(page.locator('body')).not.toHaveAttribute('data-print-called');
  failDetails = false;
  await page.locator('button[data-print-map-only]').click();
  await expect(page.locator('tour-map')).toHaveAttribute(
    'data-print-state',
    'ready',
    { timeout: 25000 },
  );
  await expect(
    page.locator('[data-print-map] .print-location-callout'),
  ).toHaveCount(3);
  await expect(
    page.locator('[data-print-inset="downtown"] .print-location-callout'),
  ).toHaveCount(3);
  await expect(
    page.locator('[data-print-map] .print-detail-extent'),
  ).toHaveCount(2);
});
