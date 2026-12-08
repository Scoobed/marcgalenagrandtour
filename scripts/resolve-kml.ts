import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { JSDOM } from 'jsdom';
import { readKML } from './lib/tours.ts';
const { values } = parseArgs({
  options: { input: { type: 'string' }, output: { type: 'string' } },
});
if (!values.input || !values.output)
  throw new Error(
    'Usage: npm run kml:resolve -- --input wrapper.kml --output full.kml',
  );
const source = readFileSync(values.input, 'utf8');
if (/<!DOCTYPE|<!ENTITY/i.test(source))
  throw new Error('Document types/entities are not accepted.');
const dom = new JSDOM('');
const xml = new dom.window.DOMParser().parseFromString(
  source,
  'application/xml',
);
const link = Array.from(xml.getElementsByTagNameNS('*', 'NetworkLink'))[0];
const href = link?.getElementsByTagNameNS('*', 'href')[0]?.textContent?.trim();
dom.window.close();
if (!href) throw new Error('No NetworkLink URL was found.');
const supplied = new URL(href);
const mid = supplied.searchParams.get('mid');
if (
  supplied.protocol !== 'https:' ||
  !['www.google.com', 'google.com'].includes(supplied.hostname) ||
  !/^\/maps\/d\/(?:u\/\d+\/)?kml$/.test(supplied.pathname) ||
  !mid ||
  !/^[A-Za-z0-9_-]+$/.test(mid)
) {
  throw new Error(
    'Only explicit public Google My Maps KML links are resolved. Export other services as a full local KML.',
  );
}
const url = new URL('https://www.google.com/maps/d/kml');
url.search = new URLSearchParams({ mid, forcekml: '1' }).toString();
const response = await fetch(url, {
  redirect: 'error',
  signal: AbortSignal.timeout(30000),
});
if (!response.ok)
  throw new Error(
    `KML export returned HTTP ${response.status}. Check map sharing or export the full KML manually.`,
  );
const data = await response.text();
if (Buffer.byteLength(data) > 15_000_000)
  throw new Error('KML exceeds the 15 MB authoring limit.');
readKML(data);
writeFileSync(values.output, data, { flag: 'wx' });
console.log(
  `Saved full KML to ${values.output}; existing files are never overwritten.`,
);
