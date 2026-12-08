import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import matter from 'gray-matter';
import { parseKML } from '../src/lib/kml';
import { routeStyle, type LegendItem } from '../src/lib/tours';
import { routeSVG } from '../src/lib/icons';
import { extractTurns } from '../src/lib/turns';
import { program } from '../src/data/event';

const guide = matter(
  readFileSync('src/content/tours/farewell-dinner.md', 'utf8'),
);
const legend: LegendItem[] = guide.data.legendItems.map((item: LegendItem) => ({
  ...item,
  kmlStyles: item.kmlStyles ?? [],
}));
const imported = parseKML(
  readFileSync('public/routes/farewell-dinner.kml', 'utf8'),
  legend,
);
const original = parseKML(
  readFileSync(
    'public/routes/imports/farewell-dinner-my-maps-original.kml',
    'utf8',
  ),
  [],
);

describe('farewell dinner source integration', () => {
  it('preserves scenic outbound, direct outbound and return as three independent lines', () => {
    expect(imported.lines.map((line) => line.category)).toEqual([
      'outbound-scenic',
      'outbound-direct',
      'return',
    ]);
    expect(imported.lines.map((line) => line.coordinates.length)).toEqual([
      554, 543, 543,
    ]);
    expect(imported.lines.map((line) => line.coordinates)).toEqual(
      original.lines.map((line) => line.coordinates),
    );
    expect(imported.lines[0]?.name).toContain('Great River Road');
    expect(imported.lines[1]?.name).toContain('Shortest');
    expect(imported.lines[2]?.name).toContain('Return');
  });
  it('keeps the four original base locations without duplicate directions-layer pins', () => {
    expect(imported.waypoints).toHaveLength(4);
    expect(
      imported.waypoints.map((point) => ({
        name: point.name,
        coordinate: point.coordinate,
      })),
    ).toEqual(
      original.waypoints
        .slice(0, 4)
        .map((point) => ({ name: point.name, coordinate: point.coordinate })),
    );
    expect(
      imported.waypoints.find((point) => point.category === 'destination')
        ?.name,
    ).toBe('Chestnut Mountain Resort');
  });
  it('clearly describes alternative routes without inventing turn instructions or travel times', () => {
    expect(guide.content).toContain('instead of');
    expect(guide.data.notice).toContain('alternatives, not consecutive legs');
    expect(guide.data.estimatedTime).toBe('Travel time not provided');
    expect(extractTurns(guide.content)).toHaveLength(0);
    expect(guide.data.generatedDirections).toBe(true);
    expect(guide.data.turnMapAppendix).toBe(true);
    expect(
      program[4]?.activities.find(
        (activity) => activity.title === 'Farewell Dinner',
      )?.guideId,
    ).toBe('farewell-dinner');
  });
  it('uses the actual legend colors and dash pattern rather than a fixed Potosi key', () => {
    expect(routeStyle('outbound-scenic', legend)).toEqual({
      color: '#a61c24',
      dashArray: undefined,
    });
    expect(routeStyle('outbound-direct', legend)).toEqual({
      color: '#245c9a',
      dashArray: undefined,
    });
    expect(routeStyle('return', legend)).toEqual({
      color: '#28633d',
      dashArray: '9 6',
    });
    expect(routeSVG('dashed')).toContain('stroke-dasharray="5 3"');
    expect(routeSVG('solid')).not.toContain('stroke-dasharray');
  });
});
