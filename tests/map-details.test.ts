import { readFileSync } from 'node:fs';
import matter from 'gray-matter';
import { describe, expect, it } from 'vitest';
import { parseKML } from '../src/lib/kml';
import {
  boxesOverlap,
  mapDetailsValid,
  placeCallout,
  type PrintCallout,
  type PrintInset,
} from '../src/lib/map-details';
import type { LegendItem } from '../src/lib/tours';
const guide = matter(
  readFileSync('src/content/tours/galena-basecamp.md', 'utf8'),
);
const insets = guide.data.printInsets as PrintInset[];
const callouts = guide.data.printCallouts as PrintCallout[];
const legend = guide.data.legendItems as LegendItem[];
const source = parseKML(
  readFileSync('public/routes/galena-basecamp.kml', 'utf8'),
  legend,
);

describe('Galena source-based map details', () => {
  it('selects the two marked clusters without duplicating source coordinates', () => {
    expect(insets.map((inset) => inset.position)).toEqual([
      'top-right',
      'bottom-left',
    ]);
    expect(
      insets.map(
        (inset) =>
          source.waypoints.filter((point) =>
            inset.categories.includes(point.category),
          ).length,
      ),
    ).toEqual([3, 3]);
    expect(
      mapDetailsValid(
        insets,
        callouts,
        legend.map((item) => item.id),
      ),
    ).toBe(true);
    expect(
      insets.every((inset) => !('bounds' in inset) && !('center' in inset)),
    ).toBe(true);
  });
  it('targets the three requested locations with their original addresses', () => {
    expect(callouts.map((callout) => callout.label)).toEqual([
      'Host Hotel',
      'Registration',
      'Trailer Parking',
    ]);
    expect(
      callouts.map(
        (callout) =>
          source.waypoints.find((point) => point.category === callout.category)
            ?.address,
      ),
    ).toEqual([
      '230 S Main St, Galena, IL 61036',
      '725 Park Ave, Galena, IL 61036',
      '1811 Field St, Galena, IL 61036',
    ]);
  });
  it('rejects repeated corners, identifiers and unknown categories', () => {
    expect(
      mapDetailsValid(
        [insets[0]!, { ...insets[1]!, position: insets[0]!.position }],
        callouts,
        legend.map((item) => item.id),
      ),
    ).toBe(false);
    expect(
      mapDetailsValid(
        insets,
        [callouts[0]!, { ...callouts[1]!, number: 1 }],
        legend.map((item) => item.id),
      ),
    ).toBe(false);
    expect(
      mapDetailsValid(
        insets,
        [{ ...callouts[0]!, category: 'unknown' }],
        legend.map((item) => item.id),
      ),
    ).toBe(false);
  });
});

describe('callout layout safety', () => {
  it('keeps preferred labels inside their map boundary', () => {
    const box = placeCallout(
      [1, 1],
      { width: 200, height: 65 },
      { width: 998, height: 590 },
      [],
    );
    expect(box.x + box.width).toBeLessThanOrEqual(990);
    expect(box.y + box.height).toBeLessThanOrEqual(582);
    expect(box.x).toBeGreaterThanOrEqual(8);
  });
  it('finds a nearby unoccupied position rather than covering an inset', () => {
    const inset = { x: 560, y: 10, width: 430, height: 230 };
    const box = placeCallout(
      [0.7, 0.1],
      { width: 200, height: 65 },
      { width: 998, height: 590 },
      [inset],
    );
    expect(boxesOverlap(box, inset)).toBe(false);
  });
  it('does not silently clip labels when no space is available', () => {
    expect(() =>
      placeCallout(
        [0, 0],
        { width: 200, height: 65 },
        { width: 100, height: 50 },
        [],
      ),
    ).toThrow('does not fit');
    expect(() =>
      placeCallout(
        [0, 0],
        { width: 200, height: 65 },
        { width: 998, height: 590 },
        [{ x: 0, y: 0, width: 998, height: 590 }],
      ),
    ).toThrow('overlap');
  });
});
