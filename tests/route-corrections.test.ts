import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import matter from 'gray-matter';
import { readKML } from '../scripts/lib/tours';
import { importFieldOfDreams } from '../scripts/lib/import-field-of-dreams';
import {
  FIELD_ORIGINAL_SHA256,
  correctedFieldCoordinates,
  fieldRouteCorrections,
  normalizeWorkingKMLWhitespace,
} from '../scripts/lib/field-route-corrections';
import { cumulativeDistances, distanceMeters } from '../src/lib/route-geometry';
import type { Coordinate } from '../src/lib/tours';

const originalText = readFileSync(
  'public/routes/imports/field-of-dreams-original.kml',
  'utf8',
);
const original = readKML(originalText);
const guide = matter(
  readFileSync('src/content/tours/galena-to-field-of-dreams.md', 'utf8'),
);
const correctedText = readFileSync(
  'public/routes/galena-to-field-of-dreams.kml',
  'utf8',
);
const corrected = readKML(correctedText, guide.data.legendItems);
const edgeKey = (a: Coordinate, b: Coordinate) => JSON.stringify([a, b]);

describe('working KML whitespace regression', () => {
  it.each(['\n', '\r\n'])(
    'cleans trailing spaces and tabs without changing %j line endings or coordinates',
    (newline) => {
      const dirty = `<kml> \t${newline}\t  ${newline}  <coordinates> -90,42,0 -91,43,0 </coordinates>\t ${newline}</kml> \t${newline}`;
      const expected = `<kml>${newline}${newline}  <coordinates> -90,42,0 -91,43,0 </coordinates>${newline}</kml>${newline}`;
      expect(normalizeWorkingKMLWhitespace(dirty)).toBe(expected);
      expect(normalizeWorkingKMLWhitespace(expected)).toBe(expected);
      expect(normalizeWorkingKMLWhitespace(dirty)).not.toMatch(/[ \t]+$/m);
    },
  );
  it('keeps the complete importer output whitespace-clean while preserving the source archive', () => {
    const exported = importFieldOfDreams(originalText);
    expect(exported).not.toMatch(/[ \t]+$/m);
    expect(exported).toBe(correctedText);
    expect(readKML(exported, guide.data.legendItems).lines).toEqual(
      corrected.lines,
    );
    expect(
      createHash('sha256')
        .update(
          readFileSync('public/routes/imports/field-of-dreams-original.kml'),
        )
        .digest('hex'),
    ).toBe(FIELD_ORIGINAL_SHA256);
  });
});

describe('approved Field of Dreams routing corrections', () => {
  it('retains the untouched source archive and applies only identical-coordinate cuts', () => {
    expect(createHash('sha256').update(originalText).digest('hex')).toBe(
      FIELD_ORIGINAL_SHA256,
    );
    expect(original.lines.reduce((n, l) => n + l.coordinates.length, 0)).toBe(
      10392,
    );
    expect(corrected.lines.reduce((n, l) => n + l.coordinates.length, 0)).toBe(
      10074,
    );
    for (const [index, line] of corrected.lines.entries()) {
      const source = original.lines[index]!;
      const correction = fieldRouteCorrections.find(
        (c) => c.category === line.category,
      );
      if (!correction) expect(line.coordinates).toEqual(source.coordinates);
      else {
        expect(source.coordinates[correction.start]).toEqual(
          source.coordinates[correction.end],
        );
        expect(line.coordinates).toEqual(
          correctedFieldCoordinates(line.category, source.coordinates),
        );
      }
      const originalEdges = new Set(
        source.coordinates
          .slice(1)
          .map((p, i) => edgeKey(source.coordinates[i]!, p)),
      );
      for (const [i, p] of line.coordinates.slice(1).entries())
        expect(originalEdges.has(edgeKey(line.coordinates[i]!, p))).toBe(true);
      expect(line.coordinates[0]).toEqual(source.coordinates[0]);
      expect(line.coordinates.at(-1)).toEqual(source.coordinates.at(-1));
    }
    expect(importFieldOfDreams(originalText)).toBe(correctedText);
    expect(() => importFieldOfDreams(originalText + '\n')).toThrow(
      'source export changed',
    );
  });
  it('finds no remaining closed excursion over 50 meters except the explicit Abbey visit', () => {
    const abbey: Coordinate = [42.3900147, -90.8093705];
    let abbeyAccesses = 0;
    for (const line of corrected.lines) {
      const distances = cumulativeDistances(line.coordinates);
      const previous = new Map<string, number>();
      for (const [i, p] of line.coordinates.entries()) {
        const key = JSON.stringify(p);
        const start = previous.get(key);
        if (start !== undefined && distances[i]! - distances[start]! > 50) {
          expect(line.category).toBe('inbound-1');
          expect(
            line.coordinates
              .slice(start, i + 1)
              .some((p) => distanceMeters(p, abbey) < 3),
          ).toBe(true);
          abbeyAccesses++;
        }
        previous.set(key, i);
      }
    }
    expect(abbeyAccesses).toBeGreaterThan(0);
  });
  it('retains no sharp bearing reversal away from the explicit Abbey turnaround', () => {
    const abbey: Coordinate = [42.3900147, -90.8093705];
    for (const line of corrected.lines) {
      const distances = cumulativeDistances(line.coordinates);
      const at = (progress: number): Coordinate => {
        const i = Math.max(
          1,
          distances.findIndex((d) => d >= progress),
        );
        const a = line.coordinates[i - 1]!,
          b = line.coordinates[i]!;
        const length = distances[i]! - distances[i - 1]!;
        const fraction = length ? (progress - distances[i - 1]!) / length : 0;
        return [
          a[0] + (b[0] - a[0]) * fraction,
          a[1] + (b[1] - a[1]) * fraction,
        ];
      };
      for (let i = 1; i < distances.length - 1; i++) {
        const d = distances[i]!;
        if (d < 20 || d > distances.at(-1)! - 20) continue;
        const a = at(d - 20),
          b = line.coordinates[i]!,
          c = at(d + 20);
        const x = Math.cos((b[0] * Math.PI) / 180);
        const u = [(b[1] - a[1]) * x, b[0] - a[0]],
          v = [(c[1] - b[1]) * x, c[0] - b[0]];
        const cosine =
          (u[0]! * v[0]! + u[1]! * v[1]!) /
          (Math.hypot(...u) * Math.hypot(...v));
        if (cosine < Math.cos((160 * Math.PI) / 180)) {
          expect(line.category).toBe('inbound-1');
          expect(distanceMeters(b, abbey)).toBeLessThan(20);
        }
      }
    }
  });
  it('shortens inbound 1 by the unwanted circuit without changing other route endpoints', () => {
    const before = cumulativeDistances(original.lines[0]!.coordinates).at(-1)!;
    const after = cumulativeDistances(corrected.lines[0]!.coordinates).at(-1)!;
    expect((before - after) / 1609.344).toBeCloseTo(6.1465, 3);
    expect(after / 1609.344).toBeCloseTo(55.432, 2);
    const inbound = guide.content
      .split('id="directions-inbound-1"')[1]!
      .split('</section>')[0]!;
    expect(inbound).not.toContain('Make a U-turn');
    expect(inbound).toContain('old document travel-time estimate is withdrawn');
    expect(guide.data.navigation.scenicMapUrl).toBeUndefined();
  });
});
