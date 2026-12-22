import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { loadTours } from './lib/tours.ts';

const { values } = parseArgs({
  options: {
    tour: { type: 'string' },
    output: { type: 'string' },
    'turn-maps': { type: 'boolean' },
    route: { type: 'string' },
    'map-only': { type: 'boolean' },
    directions: { type: 'boolean' },
  },
});
const id = values.tour || 'galena-to-potosi';
const tour = loadTours().find((tour) => tour.id === id);
if (!tour) throw new Error(`Unknown tour ${id}.`);
const route = values.route;
const mapOnly = Boolean(values['map-only']);
if (mapOnly && (!tour.data.printInsets?.length || route))
  throw new Error(
    'Map-only export requires a guide with configured detail maps and no route selector.',
  );
const includeTurns = Boolean(
  !mapOnly &&
  values['turn-maps'] &&
  tour.data.turnMapAppendix &&
  ((!tour.data.generatedDirections && !tour.data.providedDirections) || route),
);
const includeDirections = Boolean(
  route && tour.data.providedDirections && (values.directions || includeTurns),
);
if (values.directions && (!includeDirections || mapOnly))
  throw new Error(
    '--directions requires a provided-directions guide and a selected route.',
  );
if (
  route &&
  ((!tour.data.generatedDirections && !tour.data.routeMapPrint) ||
    !tour.data.legendItems.some(
      (item: { id: string; lineStyle?: string }) =>
        item.id === route && item.lineStyle,
    ))
) {
  throw new Error(
    'Choose a saved route category from a guide with generated directions or routeMapPrint enabled.',
  );
}
const output = resolve(
  values.output ||
    process.env.OUTPUT ||
    `artifacts/${id}-${route ? `${route}-` : ''}${mapOnly ? 'map' : includeTurns ? 'turns' : includeDirections ? 'directions' : 'guide'}.pdf`,
);
const port = await new Promise<number>((resolvePort, reject) => {
  const server = createServer();
  server.on('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    if (!address || typeof address === 'string') {
      server.close();
      reject(new Error('Could not allocate a preview port.'));
      return;
    }
    server.close(() => resolvePort(address.port));
  });
});
const base = (
  process.env.PAGES_URL
    ? new URL(process.env.PAGES_URL).pathname
    : (process.env.BASE_PATH ?? '/')
).replace(/\/$/, '');
const url = `http://127.0.0.1:${port}${base}/tours/${id}/`;
const child = spawn(
  process.execPath,
  [
    resolve('node_modules/astro/bin/astro.mjs'),
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
  ],
  { stdio: 'inherit' },
);
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null)
      throw new Error(
        'Preview server exited. Run make build before exporting.',
      );
    try {
      if ((await fetch(url)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  if (!ready)
    throw new Error(
      'Preview did not become ready. Run make build with the same BASE_PATH/PAGES_URL.',
    );
  browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto(url);
  await page.waitForFunction(() =>
    ['true', 'error'].includes(
      document.querySelector<HTMLElement>('tour-map')?.dataset.loaded ?? '',
    ),
  );
  if ((await page.locator('tour-map').getAttribute('data-loaded')) !== 'true')
    throw new Error(await page.locator('[data-status]').innerText());
  await page.evaluate(() => {
    window.print = () => {};
  });
  const printSelector = mapOnly
    ? 'button[data-print-map-only]'
    : route
      ? `button[data-print-route="${route}"]${includeTurns ? '[data-with-turn-maps]' : includeDirections ? '[data-with-directions]:not([data-with-turn-maps])' : ':not([data-with-turn-maps]):not([data-with-directions])'}`
      : includeTurns
        ? '[data-print-turns]'
        : '[data-print]';
  await page.locator(printSelector).click();
  await page.waitForFunction(
    () =>
      ['ready', 'error'].includes(
        document.querySelector<HTMLElement>('tour-map')?.dataset.printState ??
          '',
      ),
    undefined,
    { timeout: 45000 },
  );
  if (
    (await page.locator('tour-map').getAttribute('data-print-state')) !==
    'ready'
  )
    throw new Error(await page.locator('[data-status]').innerText());
  await page.emulateMedia({ media: 'print' });
  mkdirSync(dirname(output), { recursive: true });
  await page.pdf({
    path: output,
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
    scale: 1,
  });
  console.log(
    `PDF saved to ${output}${includeTurns ? ' (including turn-map appendix)' : ''}`,
  );
} finally {
  await browser?.close();
  child.kill('SIGTERM');
}
