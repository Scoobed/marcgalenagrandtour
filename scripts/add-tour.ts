import { parseArgs } from 'node:util';
import { scaffoldTour } from './lib/scaffold-tour.ts';
const { values } = parseArgs({
  options: {
    kml: { type: 'string' },
    slug: { type: 'string' },
    title: { type: 'string' },
  },
});
try {
  const result = scaffoldTour({
    kml: values.kml ?? '',
    slug: values.slug ?? '',
    title: values.title,
  });
  console.log(
    `Created ${result.markdownPath}\nKML: ${result.kmlPath}\nReview and author the directions before publishing; no turns were invented.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(
    'For a NetworkLink-only export, use: make resolve-kml KML="/path/to/wrapper.kml" OUTPUT="/path/to/full.kml"',
  );
  process.exitCode = 1;
}
