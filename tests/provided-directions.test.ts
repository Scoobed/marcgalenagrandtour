import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import matter from 'gray-matter';
import { readKML } from '../scripts/lib/tours';
import {
  coordinateAt,
  providedDistance,
  positionProvidedLeg,
  locateProvidedRoutes,
  providedMarkup,
  PROVIDED_START,
  PROVIDED_END,
  type ProvidedDirections,
  type ProvidedLeg,
} from '../scripts/lib/provided-directions';
import { cumulativeDistances, projectToLine } from '../src/lib/route-geometry';
import {
  extractTurns,
  readTurnMapManifest,
  turnFingerprint,
} from '../src/lib/turns';
import { renderTurnSVG } from '../scripts/lib/turn-svg';
import type { Coordinate } from '../src/lib/tours';

const guide = matter(
  readFileSync('src/content/tours/galena-to-field-of-dreams.md', 'utf8'),
);
const source = JSON.parse(
  readFileSync(
    'data/provided-directions/galena-to-field-of-dreams.json',
    'utf8',
  ),
) as ProvidedDirections;
const original = readFileSync(
  'public/routes/imports/field-of-dreams-original.kml',
  'utf8',
);
const kml = readFileSync('public/routes/galena-to-field-of-dreams.kml', 'utf8');
const route = readKML(kml, guide.data.legendItems);
const located = locateProvidedRoutes(source, route, original);
const turns = extractTurns(guide.content);

describe('provided driving instructions', () => {
  it('archives the 125-maneuver document but renders 115 corrected instructions without U-turns', () => {
    expect(
      source.routes.map((item) =>
        item.legs.reduce((n, leg) => n + leg.steps.length, 0),
      ),
    ).toEqual([19, 20, 14, 44, 21, 7]);
    expect(
      source.routes.every((item) => item.summary.startsWith('Drive ')),
    ).toBe(true);
    expect(
      source.routes
        .flatMap((item) => item.legs.flatMap((leg) => leg.steps))
        .filter((step) => /Make a U-turn/.test(step.instruction)),
    ).toHaveLength(2);
    expect(turns).toHaveLength(115);
    expect(turns.filter((step) => /U-turn/i.test(step.title))).toHaveLength(0);
    const stateCrossing = turns.find(
      (step) => step.title === 'Turn right onto Sinsinawa Rd',
    );
    expect(stateCrossing?.note).toContain('Entering Illinois');
    expect(
      turns.some((step) => /RdEntering|JanesvilleContinue/.test(step.title)),
    ).toBe(false);
    for (const item of located) {
      const rendered = turns.filter((step) => step.category === item.category);
      expect(rendered).toHaveLength(item.steps.length);
      item.steps.forEach((step, index) => {
        const [title, ...notes] = step.instruction.split(/\n+/);
        expect(rendered[index]!.title).toBe(title);
        for (const note of notes) expect(rendered[index]!.note).toContain(note);
        if (step.distanceAfter)
          expect(rendered[index]!.note).toContain(
            `Continue for ${step.distanceAfter}.`,
          );
      });
    }
    if (existsSync(source.document))
      expect(
        createHash('sha256')
          .update(readFileSync(source.document))
          .digest('hex'),
      ).toBe(source.documentSha256);
  });
  it('keeps generated positions on the correct source trace in monotonic travel order', () => {
    for (const item of located) {
      const line = route.lines.find((line) => line.category === item.category)!;
      let previous = -1;
      for (const step of item.steps) {
        expect(step.coordinate).not.toBeNull();
        expect(step.progress!).toBeGreaterThanOrEqual(previous);
        expect(
          projectToLine(step.coordinate!, line.coordinates).distance,
        ).toBeLessThan(0.51);
        expect(step.radius).toBeGreaterThanOrEqual(300);
        expect(step.radius).toBeLessThanOrEqual(750);
        previous = step.progress!;
      }
    }
  });
  it('labels every derived location as approximate in cards, SVGs and freshness data', () => {
    expect(turns.every((step) => step.location === 'estimated')).toBe(true);
    expect(
      turns.every((step) => step.note.includes('Approximate map area')),
    ).toBe(true);
    const svg = renderTurnSVG(turns[0]!, [], route);
    expect(svg).toContain('APPROXIMATE MANEUVER AREA');
    expect(svg).toContain('not a verified intersection');
    expect(svg).not.toContain('the supplied turn coordinate');
    expect(
      readTurnMapManifest('galena-to-field-of-dreams', turns, kml).steps,
    ).toHaveLength(115);
    expect(
      turnFingerprint({ ...turns[0]!, location: undefined }, kml),
    ).not.toBe(turnFingerprint(turns[0]!, kml));
  });
  it('detects edits to the document snapshot and preserves the deterministic rendered block', () => {
    const expected = providedMarkup(
      source,
      route,
      original,
      guide.data.legendItems,
    );
    const start = guide.content.indexOf(PROVIDED_START);
    const end = guide.content.indexOf(PROVIDED_END) + PROVIDED_END.length;
    expect(guide.content.slice(start, end)).toBe(expected);
    const edited = structuredClone(source);
    edited.routes[0]!.legs[0]!.steps[0]!.instruction =
      'Updated source instruction';
    expect(
      providedMarkup(edited, route, original, guide.data.legendItems),
    ).not.toBe(expected);
    expect(() =>
      locateProvidedRoutes(
        { ...source, routes: source.routes.slice(1) },
        route,
        original,
      ),
    ).toThrow('six distinct');
  });
});

describe('conservative distance positioning', () => {
  const points: Coordinate[] = [
    [42, -90],
    [42.01, -90],
    [42.02, -90],
  ];
  const total = cumulativeDistances(points).at(-1)!;
  const leg: ProvidedLeg = {
    address: 'Source anchor',
    summary: '',
    steps: [
      { instruction: 'Head north', distanceAfter: '0.5 mi', paragraph: 1 },
      { instruction: 'Turn right', distanceAfter: null, paragraph: 2 },
    ],
  };
  it('parses source feet/miles and never extrapolates past the route', () => {
    expect(providedDistance('1,224 ft')).toBeCloseTo(373.0752);
    expect(providedDistance('0.496 mi')).toBeCloseTo(798.234624);
    expect(() => providedDistance('not a distance')).toThrow();
    expect(coordinateAt(points, 0)).toEqual(points[0]);
    expect(coordinateAt(points, total)).toEqual(points.at(-1));
    expect(() => coordinateAt(points, total + 0.001)).toThrow('outside');
    expect(() => coordinateAt(points, -1)).toThrow('outside');
  });
  it('uses explicit review cards rather than forcing a mismatched leg onto the map', () => {
    expect(
      positionProvidedLeg(leg, points, 0, total, true).every(
        (step) => step.coordinate === null,
      ),
    ).toBe(true);
    expect(
      positionProvidedLeg(leg, points, 0, total, false, 200).every(
        (step) => step.coordinate === null,
      ),
    ).toBe(true);
  });
  it('stops positioning after a missing intermediate distance instead of inventing one', () => {
    const missing = {
      ...leg,
      steps: [{ ...leg.steps[0]!, distanceAfter: null }, leg.steps[1]!],
    };
    const positioned = positionProvidedLeg(missing, points, 0, 100, false);
    expect(positioned[0]!.coordinate).not.toBeNull();
    expect(positioned[1]!.coordinate).toBeNull();
    expect(positioned[1]!.review).toContain('LOCATION REVIEW REQUIRED');
  });
  it('rejects unrecognized provenance instead of presenting it as a supplied coordinate', () => {
    expect(() =>
      extractTurns(
        '<ol class="turn-list"><li><button data-turn data-lat="42" data-lng="-90" data-map-location="verified"><strong>Turn</strong></button></li></ol>',
      ),
    ).toThrow('unknown map-location');
  });
});
