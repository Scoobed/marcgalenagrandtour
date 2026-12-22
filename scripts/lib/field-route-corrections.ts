import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import type { Coordinate } from '../../src/lib/tours.ts';

export const FIELD_ORIGINAL_SHA256 =
  '288e49e0237bc4c03b2741d79881e7c235536140f78a474f182a9cece5dbdf63';

// Generated working output only; archived inputs must remain byte-for-byte intact.
export function normalizeWorkingKMLWhitespace(xml: string): string {
  return xml.replace(/[ \t]+$/gm, '');
}

export const fieldRouteCorrections = [
  {
    category: 'outbound-2',
    originalCount: 1578,
    start: 1573,
    end: 1577,
    join: [42.49773, -91.05405] as Coordinate,
    reason:
      'Removed the short post-arrival reversal after the first arrival at Field of Dreams.',
  },
  {
    category: 'inbound-1',
    originalCount: 2307,
    start: 1648,
    end: 1956,
    join: [42.47906, -90.48669] as Coordinate,
    reason:
      'Removed the N High Ridge / Sinsinawa circuit containing both unintended road U-turns. The New Melleray Abbey visit is retained.',
  },
  {
    category: 'outbound-1',
    originalCount: 1595,
    start: 1588,
    end: 1594,
    join: [42.49773, -91.05405] as Coordinate,
    reason:
      'Removed the post-arrival out-and-back after the first arrival at Field of Dreams.',
  },
] as const;

export const omittedInboundParagraphs = new Map([
  [75, 'Slight right onto W Valley Rd'],
  [77, 'Continue straight onto N High Ridge Rd'],
  [79, 'Make a U-turn'],
  [81, 'Turn right onto W Valley Rd'],
  [83, 'Slight left onto N High Ridge Rd'],
  [85, 'Turn left onto W Doyle Rd/Sinsinawa Rd'],
  [87, 'Make a U-turn'],
  [89, 'Turn right onto N High Ridge Rd'],
]);

export const omittedOutboundParagraphs = new Map([
  [273, 'Keep right'],
  [275, 'Turn left'],
]);

export function correctedFieldCoordinates(
  category: string,
  points: Coordinate[],
): Coordinate[] {
  const correction = fieldRouteCorrections.find(
    (item) => item.category === category,
  );
  if (!correction) return points;
  if (
    points.length !== correction.originalCount ||
    JSON.stringify(points[correction.start]) !==
      JSON.stringify(correction.join) ||
    JSON.stringify(points[correction.end]) !== JSON.stringify(correction.join)
  )
    throw new Error(
      `Review the shared source-coordinate splice for ${category}; the original geometry changed.`,
    );
  return [
    ...points.slice(0, correction.start + 1),
    ...points.slice(correction.end + 1),
  ];
}

export function applyFieldRouteCorrections(
  normalized: string,
  original: string,
): string {
  if (
    createHash('sha256').update(original).digest('hex') !==
    FIELD_ORIGINAL_SHA256
  )
    throw new Error(
      'The Field of Dreams source export changed. Review the approved route corrections before importing it.',
    );
  const dom = new JSDOM('');
  try {
    const xml = new dom.window.DOMParser().parseFromString(
      normalized,
      'application/xml',
    );
    for (const correction of fieldRouteCorrections) {
      const placemarks = Array.from(
        xml.getElementsByTagNameNS('*', 'Placemark'),
      ).filter((node) =>
        Array.from(node.getElementsByTagNameNS('*', 'Data')).some(
          (field) =>
            field.getAttribute('name') === 'category' &&
            field.textContent === correction.category,
        ),
      );
      if (placemarks.length !== 1)
        throw new Error(
          `Expected one source route for ${correction.category}.`,
        );
      const coordinates = placemarks[0]!
        .getElementsByTagNameNS('*', 'LineString')[0]!
        .getElementsByTagNameNS('*', 'coordinates')[0]!;
      const tokens = coordinates.textContent!.trim().split(/\s+/);
      const points = tokens.map((token) => {
        const [lng, lat] = token.split(',').map(Number);
        return [lat!, lng!] as Coordinate;
      });
      correctedFieldCoordinates(correction.category, points);
      if (tokens[correction.start] !== tokens[correction.end])
        throw new Error(
          'The correction must join exactly identical source coordinates, including altitude.',
        );
      coordinates.textContent = [
        ...tokens.slice(0, correction.start + 1),
        ...tokens.slice(correction.end + 1),
      ].join('\n');
    }
    return normalizeWorkingKMLWhitespace(
      `<?xml version="1.0" encoding="UTF-8"?>\n${new dom.window.XMLSerializer().serializeToString(xml)}\n`,
    );
  } finally {
    dom.window.close();
  }
}
