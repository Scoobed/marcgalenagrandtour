import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { importFieldOfDreams } from './lib/import-field-of-dreams.ts';

const { values } = parseArgs({ options: { source: { type: 'string' } } });
if (!values.source)
  throw new Error(
    'Usage: node scripts/import-field-of-dreams.ts --source full.kml',
  );
const source = readFileSync(values.source);
const normalized = importFieldOfDreams(source.toString('utf8'));
mkdirSync(resolve('public/routes/imports'), { recursive: true });
writeFileSync(
  resolve('public/routes/imports/field-of-dreams-original.kml'),
  source,
);
writeFileSync(
  resolve('public/routes/galena-to-field-of-dreams.kml'),
  normalized,
);
console.log(
  'Imported six routes and applied approved shared-coordinate excursion removals; the original source snapshot is unchanged.',
);
