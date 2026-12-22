import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import matter from 'gray-matter';
import { parseKML } from '../src/lib/kml';
import { routeStyle, type LegendItem } from '../src/lib/tours';
import { extractTurns } from '../src/lib/turns';
import {
  fieldRouteIds,
  importFieldOfDreams,
} from '../scripts/lib/import-field-of-dreams';
import { program } from '../src/data/event';
import { correctedFieldCoordinates } from '../scripts/lib/field-route-corrections';

const source = readFileSync(
  'public/routes/imports/field-of-dreams-original.kml',
  'utf8',
);
const normalized = readFileSync(
  'public/routes/galena-to-field-of-dreams.kml',
  'utf8',
);
const guide = matter(
  readFileSync('src/content/tours/galena-to-field-of-dreams.md', 'utf8'),
);
const legend = guide.data.legendItems as LegendItem[];
const original = parseKML(source, []);
const imported = parseKML(normalized, legend);

describe('Field of Dreams source integration', () => {
  it('retains six lines and applies only the approved closed-excursion coordinate removals', () => {
    expect(imported.lines).toHaveLength(6);
    expect(imported.lines.map((line) => line.coordinates)).toEqual(
      original.lines.map((line, index) =>
        correctedFieldCoordinates(
          imported.lines[index]!.category,
          line.coordinates,
        ),
      ),
    );
    expect(imported.lines.map((line) => line.coordinates.length)).toEqual([
      1999, 1574, 2207, 1445, 1589, 1260,
    ]);
    expect(new Set(imported.lines.map((line) => line.category))).toEqual(
      new Set(fieldRouteIds),
    );
    expect(importFieldOfDreams(source)).toBe(normalized);
  });
  it('keeps every distinct named source pin without inventing or snapping locations', () => {
    const key = (point: (typeof original.waypoints)[number]) =>
      JSON.stringify([point.name, point.coordinate]);
    expect(new Set(imported.waypoints.map(key))).toEqual(
      new Set(original.waypoints.map(key)),
    );
    expect(imported.waypoints).toHaveLength(24);
    expect(
      imported.waypoints.filter((point) => point.category === 'place'),
    ).toHaveLength(4);
    expect(
      imported.waypoints.filter((point) => point.category === 'activity'),
    ).toHaveLength(5);
    expect(
      imported.waypoints.some((point) => point.category === 'uncategorized'),
    ).toBe(false);
  });
  it('does not reverse inbound routes or invent a connector from the movie site', () => {
    expect(
      imported.lines.find((line) => line.category === 'inbound-1')
        ?.coordinates[0],
    ).toEqual([42.49773, -91.05405]);
    expect(
      imported.lines.find((line) => line.category === 'inbound-2')
        ?.coordinates[0],
    ).toEqual([42.48259, -91.11113]);
    expect(
      imported.lines.find((line) => line.category === 'inbound-3')
        ?.coordinates[0],
    ).toEqual([42.48208, -91.11177]);
    expect(guide.data.notice).toContain(
      'Matching option numbers do not imply paired round trips',
    );
    expect(guide.data.notice).toContain('Inbound 2 and 3 start in Dyersville');
    expect(extractTurns(guide.content)).toHaveLength(115);
    expect(guide.data.providedDirections).toBe(true);
    expect(guide.data.generatedDirections).not.toBe(true);
    expect(guide.data.routeMapPrint).toBe(true);
  });
  it('uses separate solid outbound and dashed inbound legend styles', () => {
    const routes = legend.filter((item) => item.lineStyle);
    expect(routes.map((item) => item.id)).toEqual([...fieldRouteIds]);
    expect(new Set(routes.map((item) => item.color)).size).toBe(6);
    for (const item of routes)
      expect(routeStyle(item.id, legend).dashArray).toBe(
        item.id.startsWith('inbound') ? '9 6' : undefined,
      );
    expect(
      program[1]?.activities.find(
        (item) => item.title === 'Field of Dreams driving tour',
      ),
    ).toMatchObject({
      guideId: 'galena-to-field-of-dreams',
      note: 'Group tour; departure time to be confirmed.',
    });
  });
  it('rejects unexpected route layers and NetworkLink-only files', () => {
    expect(() =>
      importFieldOfDreams(
        source.replaceAll('Inbound - Option #3', 'Inbound - Option #4'),
      ),
    ).toThrow('unexpected route layer');
    expect(() =>
      importFieldOfDreams(
        readFileSync('public/routes/imports/potosi-network-link.kml', 'utf8'),
      ),
    ).toThrow('NetworkLink-only');
  });
});
