import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { JSDOM } from 'jsdom';
import { readKML } from './lib/tours.ts';

const { values } = parseArgs({
  options: { source: { type: 'string' }, wrapper: { type: 'string' } },
});
if (!values.source)
  throw new Error(
    'Usage: node scripts/import-farewell-dinner.ts --source full.kml [--wrapper original-link.kml]',
  );
const source = readFileSync(values.source, 'utf8');
readKML(source);
const dom = new JSDOM('');
const parser = new dom.window.DOMParser();
const input = parser.parseFromString(source, 'application/xml');
const namespace = 'http://www.opengis.net/kml/2.2';
const output = parser.parseFromString(
  `<kml xmlns="${namespace}"><Document><name>Farewell Dinner — Galena to Chestnut Mountain Resort</name></Document></kml>`,
  'application/xml',
);
const document = output.getElementsByTagNameNS('*', 'Document')[0]!;
const folders = Array.from(input.getElementsByTagNameNS('*', 'Folder'));
const folderName = (folder: Element) =>
  Array.from(folder.children)
    .find((child) => child.localName === 'name')
    ?.textContent?.trim() ?? '';
const base = folders.find((folder) => folderName(folder) === 'Base');
if (!base)
  throw new Error('Expected the supplied Base folder with dinner locations.');
const categories = new Map([
  ['DeSoto House Hotel', 'host-hotel'],
  ['Casper Bluff Land & Water Reserve', 'scenic-stop'],
  ['Chestnut Mountain Resort', 'destination'],
  ['S River and W Sand Hill Rd', 'route-waypoint'],
]);
function append(original: Element, category: string) {
  const copy = output.importNode(original, true);
  for (const child of Array.from(copy.children)) {
    if (child.localName === 'styleUrl') child.remove();
  }
  let extended = Array.from(copy.children).find(
    (child) => child.localName === 'ExtendedData',
  );
  if (!extended) {
    extended = output.createElementNS(namespace, 'ExtendedData');
    copy.append(extended);
  }
  const field = output.createElementNS(namespace, 'Data');
  field.setAttribute('name', 'category');
  const value = output.createElementNS(namespace, 'value');
  value.textContent = category;
  field.append(value);
  extended.append(field);
  document.append(copy);
}
for (const placemark of Array.from(base.children).filter(
  (child) => child.localName === 'Placemark',
)) {
  const name =
    placemark.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim() ?? '';
  const category = categories.get(name);
  if (!category)
    throw new Error(
      `Review the unexpected base location before importing: ${name}`,
    );
  append(placemark, category);
}
const alternatives = [
  {
    id: 'outbound-scenic',
    matches: (name: string) =>
      name.startsWith('Outbound') && name.endsWith('Great River Road'),
  },
  {
    id: 'outbound-direct',
    matches: (name: string) =>
      name.startsWith('Outbound') && name.endsWith('Shortest'),
  },
  { id: 'return', matches: (name: string) => name.startsWith('Return') },
];
for (const alternative of alternatives) {
  const matches = folders.filter((folder) =>
    alternative.matches(folderName(folder)),
  );
  if (matches.length !== 1)
    throw new Error(
      `Expected exactly one ${alternative.id} folder; review the updated source export.`,
    );
  const lines = Array.from(
    matches[0]!.getElementsByTagNameNS('*', 'Placemark'),
  ).filter(
    (placemark) => placemark.getElementsByTagNameNS('*', 'LineString').length,
  );
  if (lines.length !== 1)
    throw new Error(
      `Expected exactly one saved route line for ${alternative.id}.`,
    );
  append(lines[0]!, alternative.id);
}
const normalized = `<?xml version="1.0" encoding="UTF-8"?>\n${new dom.window.XMLSerializer().serializeToString(output)}\n`;
const imported = readKML(normalized);
if (imported.waypoints.length !== 4 || imported.lines.length !== 3)
  throw new Error(
    'Dinner import must retain four base places and three separate routes.',
  );
mkdirSync(resolve('public/routes/imports'), { recursive: true });
writeFileSync(
  resolve('public/routes/imports/farewell-dinner-my-maps-original.kml'),
  source,
);
if (values.wrapper)
  writeFileSync(
    resolve('public/routes/imports/farewell-dinner-network-link.kml'),
    readFileSync(values.wrapper),
  );
writeFileSync(resolve('public/routes/farewell-dinner.kml'), normalized);
dom.window.close();
console.log(
  'Imported four source locations and scenic outbound, direct outbound, and return route lines without altering their coordinates.',
);
