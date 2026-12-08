import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs';
import { resolve } from 'node:path';
import matter from 'gray-matter';
import { readKML } from './tours.ts';

export function scaffoldTour(options: {
  kml: string;
  slug: string;
  title?: string;
  root?: string;
}) {
  const root = options.root ?? process.cwd();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(options.slug))
    throw new Error(
      'SLUG must use lowercase letters, numbers and hyphens only.',
    );
  if (!options.kml)
    throw new Error('Provide a KML file with KML=/path/to/tour.kml.');
  const input = resolve(root, options.kml);
  const source = readFileSync(input, 'utf8');
  if (Buffer.byteLength(source) > 15_000_000)
    throw new Error('KML is larger than the 15 MB authoring limit.');
  const route = readKML(source);
  const markdownPath = resolve(root, `src/content/tours/${options.slug}.md`);
  const kmlPath = resolve(root, `public/routes/${options.slug}.kml`);
  if (existsSync(markdownPath))
    throw new Error(`Refusing to overwrite ${markdownPath}.`);
  if (input !== kmlPath && existsSync(kmlPath))
    throw new Error(`Refusing to overwrite ${kmlPath}.`);
  const firstLine = route.lines[0]?.coordinates;
  const origin = firstLine?.[0] ?? route.waypoints[0]!.coordinate;
  const destination = firstLine?.at(-1) ?? route.waypoints.at(-1)!.coordinate;
  const categories = [
    ...new Set([
      ...route.lines.map((line) => line.category),
      ...route.waypoints.map((point) => point.category),
    ]),
  ];
  if (categories.some((category) => !/^[a-z][a-z0-9-]*$/.test(category))) {
    throw new Error(
      'KML category values must be lowercase hyphenated IDs before scaffolding a guide.',
    );
  }
  const palette = ['#a61c24', '#245c9a', '#28633d', '#925600', '#006978'];
  const data = {
    title:
      options.title?.trim() ||
      options.slug
        .split('-')
        .map((part) => part[0]!.toUpperCase() + part.slice(1))
        .join(' '),
    subtitle:
      'New tour — review the source locations and add organizer-approved directions.',
    totalDistance: 'To be confirmed',
    estimatedTime: 'To be confirmed',
    kmlFile: `/routes/${options.slug}.kml`,
    kind: route.lines.length ? 'driving' : 'basecamp',
    printLayout: 'letter-landscape',
    turnMapAppendix: false,
    notice:
      'DRAFT: Route instructions, access, mileage and timing need organizer review. A KML line or pin list is not a verified turn-by-turn guide.',
    navigation: { origin, destination },
    legendItems: categories.map((id, index) => ({
      id,
      label:
        id === 'uncategorized'
          ? 'Imported locations / route'
          : id.replaceAll('-', ' '),
      iconType: route.lines.length ? 'flag' : 'pin',
      color: palette[index % palette.length],
      kmlStyles: [],
      ...(route.lines.some((line) => line.category === id)
        ? { lineStyle: id === 'return' ? 'dashed' : 'solid' }
        : {}),
    })),
  };
  const content = `\n## Organizer review required\n\nThis guide was scaffolded from the supplied KML. No driving maneuvers have been inferred from line vertices or unordered pins.\n\nConfirm the title, mileage, travel time, navigation endpoints, legend categories and public access. Add your custom My Maps link as \`navigation.scenicMapUrl\` if available.\n\n## Verified directions\n\nCopy the reviewed \`.route-leg\` / \`.turn-list\` HTML structure from the Potosi guide. Give coordinate-backed turns \`data-turn\`, \`data-lat\` and \`data-lng\`; use a text-only \`.turn-step\` when a coordinate is not known. Set the leg's \`data-route-category\` to its KML category.\n\nAfter reviewing the directions, set \`turnMapAppendix: true\`, run \`make maps TOUR=${options.slug}\`, then \`make verify\`. Keep the generated maps and their cached road data with the project.\n`;
  mkdirSync(resolve(root, 'public/routes'), { recursive: true });
  mkdirSync(resolve(root, 'src/content/tours'), { recursive: true });
  let copied = false;
  try {
    if (input !== kmlPath) {
      writeFileSync(kmlPath, source, { flag: 'wx' });
      copied = true;
    }
    writeFileSync(markdownPath, matter.stringify(content, data), {
      flag: 'wx',
    });
  } catch (error) {
    if (copied) unlinkSync(kmlPath);
    throw error;
  }
  return { markdownPath, kmlPath };
}
