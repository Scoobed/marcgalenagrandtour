import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import matter from 'gray-matter';
import { readKML } from './lib/tours.ts';
import {
  PROVIDED_START,
  PROVIDED_END,
  providedMarkup,
  locateProvidedRoutes,
  type ProvidedDirections,
} from './lib/provided-directions.ts';

const { values } = parseArgs({ options: { check: { type: 'boolean' } } });
const file = 'src/content/tours/galena-to-field-of-dreams.md';
const source = readFileSync(file, 'utf8');
const guide = matter(source);
const data = JSON.parse(
  readFileSync(
    'data/provided-directions/galena-to-field-of-dreams.json',
    'utf8',
  ),
) as ProvidedDirections;
const original = readFileSync(
  'public/routes/imports/field-of-dreams-original.kml',
  'utf8',
);
const kml = readFileSync(`public${guide.data.kmlFile}`, 'utf8');
const route = readKML(kml, guide.data.legendItems);
const markup = providedMarkup(data, route, original, guide.data.legendItems);
const start = source.indexOf(PROVIDED_START);
const end = source.indexOf(PROVIDED_END);
if (start < 0 !== end < 0)
  throw new Error('Incomplete provided-directions block.');
const current =
  start >= 0 ? source.slice(start, end + PROVIDED_END.length) : '';
if (values.check) {
  if (current !== markup)
    throw new Error(
      'Provided driving instructions are stale. Run node scripts/field-directions.ts, then make maps TOUR=galena-to-field-of-dreams.',
    );
} else {
  const updated =
    start >= 0
      ? source.slice(0, start) +
        markup +
        source.slice(end + PROVIDED_END.length)
      : source.trimEnd() + '\n\n' + markup + '\n';
  writeFileSync(file, updated);
}
for (const item of locateProvidedRoutes(data, route, original))
  console.log(
    `${item.category}: ${item.steps.length} instructions, ${item.steps.filter((step) => step.coordinate).length} approximate map areas; unresolved locations require review.`,
  );
