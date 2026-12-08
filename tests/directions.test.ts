import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import matter from 'gray-matter';
import { describe, expect, it } from 'vitest';
import type { Coordinate, LegendItem } from '../src/lib/tours';
import {
  cumulativeDistances,
  discreteFrechet,
  formatDrivingDistance,
  projectToLine,
  sampleLine,
  simplifyIndices,
  traceChunks,
} from '../src/lib/route-geometry';
import { directionsMarkup, readSavedDirections } from '../src/lib/directions';
import { extractTurns } from '../src/lib/turns';
import {
  maneuverInstruction,
  mergeMatches,
  validateMatch,
  type Candidate,
  type CheckedChunk,
  type MatchResponse,
} from '../scripts/lib/matching';

const points: Coordinate[] = [
  [42, -90],
  [42.001, -90],
  [42.001, -89.999],
];
const chunk = traceChunks(points)[0]!;
function matching(line = points): MatchResponse {
  return {
    code: 'Ok',
    tracepoints: chunk.points.map(() => ({ distance: 1, matchings_index: 0 })),
    matchings: [
      {
        confidence: 0.99,
        geometry: { coordinates: line.map(([lat, lng]) => [lng, lat]) },
        legs: [
          {
            steps: [
              {
                name: 'First Street',
                maneuver: { type: 'depart', location: [-90, 42] },
              },
              {
                name: '',
                maneuver: { type: 'arrive', location: [-89.999, 42.001] },
              },
            ],
          },
        ],
      },
    ],
  };
}
const guide = matter(
  readFileSync('src/content/tours/farewell-dinner.md', 'utf8'),
);
const kml = readFileSync('public/routes/farewell-dinner.kml', 'utf8');
const legend = guide.data.legendItems as LegendItem[];
const notes = guide.data.directionNotes as Record<string, string[]>;
const saved = readSavedDirections('farewell-dinner', kml, legend, notes);

describe('bounded source geometry', () => {
  it('keeps corners and endpoint order during simplification', () => {
    expect(simplifyIndices(points)).toEqual([0, 1, 2]);
    expect(projectToLine([42.0005, -90], points).distance).toBeLessThan(0.1);
    expect(cumulativeDistances(points).at(-1)).toBeGreaterThan(190);
  });
  it('uses overlapping bounded traces with contiguous ownership', () => {
    const route = Array.from({ length: 60 }, (_, index): Coordinate => [
      42 + index * 0.0005,
      -90 + (index % 2) * 0.001,
    ]);
    const chunks = traceChunks(route);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.points.length <= 10)).toBe(true);
    expect(chunks[0]!.startIndex).toBe(0);
    expect(chunks.at(-1)!.endIndex).toBe(route.length - 1);
    for (let index = 1; index < chunks.length; index++) {
      expect(chunks[index]!.startIndex).toBeLessThan(
        chunks[index - 1]!.endIndex,
      );
      expect(chunks[index]!.ownerStart).toBe(chunks[index - 1]!.ownerEnd);
    }
  });
  it('detects reversed travel order even on the same road shape', () => {
    expect(
      discreteFrechet(sampleLine(points), sampleLine([...points].reverse())),
    ).toBeGreaterThan(35);
  });
  it('formats American driving distances in feet and miles', () => {
    expect(formatDrivingDistance(25)).toBe('75 ft');
    expect(formatDrivingDistance(1609.344)).toBe('1.0 mi');
    expect(formatDrivingDistance(5)).toBe('at this point');
  });
});

describe('fail-closed matching checks', () => {
  it('accepts a continuous closely matched trace', () => {
    expect(validateMatch(chunk, matching()).accepted).toBe(true);
  });
  it('rejects a shortcut and reversed travel order', () => {
    expect(
      validateMatch(chunk, matching([points[0]!, points[2]!])).accepted,
    ).toBe(false);
    expect(validateMatch(chunk, matching([...points].reverse())).accepted).toBe(
      false,
    );
  });
  it('rejects dropped points, large snapping distance, low confidence and split matches', () => {
    const dropped = matching();
    dropped.tracepoints![0] = null;
    expect(validateMatch(chunk, dropped).accepted).toBe(false);
    const snapped = matching();
    snapped.tracepoints![0]!.distance = 40;
    expect(validateMatch(chunk, snapped).accepted).toBe(false);
    const low = matching();
    low.matchings![0]!.confidence = 0.2;
    expect(validateMatch(chunk, low).accepted).toBe(false);
    const split = matching();
    split.matchings!.push(split.matchings![0]!);
    expect(validateMatch(chunk, split).accepted).toBe(false);
    expect(validateMatch(chunk, { code: 'NoMatch' }).accepted).toBe(false);
  });
});

describe('maneuver wording and overlap handling', () => {
  it('uses real modifiers and marks unsupported/unnamed maneuvers for review', () => {
    expect(
      maneuverInstruction(
        {
          name: 'Green Street',
          maneuver: { type: 'turn', modifier: 'right', location: [-90, 42] },
        },
        'Hotel',
        'Resort',
      ).instruction,
    ).toBe('Turn right onto Green Street.');
    expect(
      maneuverInstruction(
        {
          name: '',
          maneuver: { type: 'turn', modifier: 'left', location: [-90, 42] },
        },
        'Hotel',
        'Resort',
      ).review,
    ).toBe(true);
    expect(
      maneuverInstruction(
        { name: 'Road', maneuver: { type: 'unknown', location: [-90, 42] } },
        'Hotel',
        'Resort',
      ).instruction,
    ).toContain('REVIEW REQUIRED');
    expect(
      maneuverInstruction(
        {
          name: 'Road',
          maneuver: { type: 'turn', modifier: 'uturn', location: [-90, 42] },
        },
        'Hotel',
        'Resort',
      ).review,
    ).toBe(true);
  });
  it('merges overlap duplicates and suppresses internal depart/arrive steps', () => {
    const candidate = (progress: number, type: string): Candidate => ({
      progress,
      coordinate: [42, -90],
      margin: 25,
      source: {
        name: 'Road',
        maneuver: {
          type,
          modifier: type === 'turn' ? 'right' : undefined,
          location: [-90, 42],
        },
      },
    });
    const accepted: CheckedChunk = {
      chunk,
      accepted: true,
      reason: 'fixture',
      candidates: [
        candidate(0, 'depart'),
        candidate(50, 'depart'),
        candidate(90, 'turn'),
        candidate(91, 'turn'),
        candidate(100, 'arrive'),
        candidate(cumulativeDistances(points).at(-1)!, 'arrive'),
      ],
    };
    const route = mergeMatches(
      'outbound',
      'Outbound',
      '#a61c24',
      points,
      [accepted],
      'Hotel',
      'Resort',
    );
    expect(route.steps.map((step) => step.type)).toEqual([
      'depart',
      'turn',
      'arrive',
    ]);
  });
  it('turns rejected trace coverage into an explicit manual-instruction step', () => {
    const route = mergeMatches(
      'outbound',
      'Outbound',
      '#a61c24',
      points,
      [{ chunk, accepted: false, reason: 'Dropped trace', candidates: [] }],
      'Hotel',
      'Resort',
    );
    expect(route.status).toBe('needs-review');
    expect(route.steps[0]?.coordinate).toBeNull();
    expect(route.steps[0]?.instruction).toContain(
      'MANUAL INSTRUCTIONS REQUIRED',
    );
  });
});

describe('shipped dinner drafts', () => {
  it('has distinct sequences, approximate source distances and no artificial chunk endpoints', () => {
    expect(saved.routes.map((route) => route.category)).toEqual([
      'outbound-scenic',
      'outbound-direct',
      'return',
    ]);
    expect(saved.routes.map((route) => route.steps.length)).toEqual([
      17, 10, 12,
    ]);
    for (const route of saved.routes) {
      expect(route.steps.filter((step) => step.type === 'depart')).toHaveLength(
        1,
      );
      expect(route.steps.filter((step) => step.type === 'arrive')).toHaveLength(
        1,
      );
      expect(route.checks.every((check) => check.accepted)).toBe(true);
      expect(route.steps.every((step) => step.distanceMeters >= 0)).toBe(true);
    }
    expect(
      saved.routes[0]!.steps.filter((step) => step.type === 'gap'),
    ).toHaveLength(1);
    expect(
      saved.routes[0]!.steps.find((step) => step.type === 'gap')?.note,
    ).toContain('collapsed');
    expect(saved.routes[1]!.status).toBe('draft');
  });
  it('keeps draft warnings, route categories, map colors and safe HTML in a shared extraction source', () => {
    const html = directionsMarkup(saved);
    const steps = extractTurns(html);
    expect(steps).toHaveLength(39);
    expect(steps.find((step) => step.category === 'return')?.color).toBe(
      '#28633d',
    );
    expect(html).toContain('DRAFT — organizer review required');
    const escaped = structuredClone(saved);
    escaped.routes[0]!.steps[0]!.instruction = '<script>unsafe</script>';
    expect(directionsMarkup(escaped)).toContain('&lt;script&gt;');
    expect(directionsMarkup(escaped)).not.toContain('<script>');
  });
  it('rejects stale geometry, notes and label/colors without making API calls', () => {
    expect(() =>
      readSavedDirections('farewell-dinner', kml + '\n', legend, notes),
    ).toThrow('Stale generated directions');
    expect(() =>
      readSavedDirections('farewell-dinner', kml, legend, {
        ...notes,
        return: ['Changed'],
      }),
    ).toThrow('Stale generated directions');
    const changed = legend.map((item) => ({ ...item, color: '#000000' }));
    expect(() =>
      readSavedDirections('farewell-dinner', kml, changed, notes),
    ).toThrow('Stale generated directions');
  });
  it('rejects an attempted promotion to field-approved status', () => {
    const root = mkdtempSync(resolve(tmpdir(), 'galena-directions-test-'));
    try {
      mkdirSync(resolve(root, 'data/directions/farewell-dinner'), {
        recursive: true,
      });
      const tampered = structuredClone(saved);
      (tampered.routes[0] as unknown as { status: string }).status = 'approved';
      writeFileSync(
        resolve(root, 'data/directions/farewell-dinner/manifest.json'),
        JSON.stringify(tampered),
      );
      expect(() =>
        readSavedDirections('farewell-dinner', kml, legend, notes, root),
      ).toThrow('Invalid generated route');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
