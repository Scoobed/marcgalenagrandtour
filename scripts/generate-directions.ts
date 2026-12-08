import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTours, readKML } from './lib/tours.ts';
import {
  mergeMatches,
  validateMatch,
  type MatchResponse,
  type CheckedChunk,
} from './lib/matching.ts';
import {
  directionsFingerprint,
  readSavedDirections,
  DIRECTIONS_VERSION,
  type SavedDirections,
} from '../src/lib/directions.ts';
import { traceChunks, distanceMeters } from '../src/lib/route-geometry.ts';
import type { Coordinate, LegendItem } from '../src/lib/tours.ts';

const { values } = parseArgs({
  options: {
    tour: { type: 'string' },
    check: { type: 'boolean' },
    refresh: { type: 'boolean' },
  },
});
const tours = loadTours(process.cwd(), false).filter(
  (tour) =>
    tour.data.generatedDirections && (!values.tour || tour.id === values.tour),
);
if (values.tour && !tours.length)
  throw new Error(`No generated-directions guide named ${values.tour}.`);
const endpoint = new URL(
  process.env.DIRECTIONS_MATCH_URL ??
    'https://routing.openstreetmap.de/routed-car/match/v1/driving',
);
if (
  endpoint.protocol !== 'https:' ||
  endpoint.username ||
  endpoint.password ||
  endpoint.search ||
  endpoint.hash
) {
  throw new Error(
    'DIRECTIONS_MATCH_URL must be an HTTPS service URL without credentials or query parameters.',
  );
}
let lastRequest = 0;
for (const tour of tours) {
  const legend: LegendItem[] = tour.data.legendItems;
  const notes: Record<string, string[]> = tour.data.directionNotes ?? {};
  if (values.check) {
    const saved = readSavedDirections(tour.id, tour.kml, legend, notes);
    console.log(
      `${tour.id}: ${saved.routes.length} source-current draft route sequences (${saved.routes.filter((route) => route.status === 'needs-review').length} need manual review).`,
    );
    continue;
  }
  const source = readKML(tour.kml, legend);
  const directory = resolve(`data/directions/${tour.id}`);
  mkdirSync(resolve(directory, 'matches'), { recursive: true });
  const nearestPlace = (coordinate: Coordinate) => {
    const points = source.waypoints
      .map((point) => ({
        name: point.name,
        distance: distanceMeters(coordinate, point.coordinate),
      }))
      .sort((a, b) => a.distance - b.distance);
    return points[0] && points[0].distance < 150
      ? points[0].name
      : 'the saved route point';
  };
  const routes: SavedDirections['routes'] = [];
  for (const line of source.lines) {
    const item = legend.find((item) => item.id === line.category);
    if (!item) throw new Error(`Missing route legend for ${line.category}.`);
    const chunks = traceChunks(line.coordinates);
    const checks: CheckedChunk[] = [];
    console.log(
      `${line.category}: ${line.coordinates.length} original coordinates, ${chunks.length} overlapping sections.`,
    );
    for (const chunk of chunks) {
      const request = {
        endpoint: endpoint.href,
        coordinates: chunk.points,
        radiusMeters: 25,
        waypoints: [0, chunk.points.length - 1],
      };
      const key = createHash('sha256')
        .update(JSON.stringify(request))
        .digest('hex');
      const file = resolve(directory, `matches/${key}.json`);
      let response: MatchResponse;
      if (!values.refresh && existsSync(file)) {
        response = JSON.parse(readFileSync(file, 'utf8')).response;
      } else {
        const delay = Math.max(0, 1150 - (Date.now() - lastRequest));
        if (delay)
          await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));
        const coordinates = chunk.points
          .map(([lat, lng]) => `${lng},${lat}`)
          .join(';');
        const url = `${endpoint.href.replace(/\/$/, '')}/${coordinates}?steps=true&geometries=geojson&overview=full&waypoints=0;${chunk.points.length - 1}&radiuses=${chunk.points.map(() => '25').join(';')}&gaps=ignore&tidy=false`;
        lastRequest = Date.now();
        const result = await fetch(url, {
          headers: {
            'User-Agent':
              'GalenaGrandTour/1.0 (route-instruction authoring; https://github.com/Scoobed/marcgalenagrandtour)',
          },
          signal: AbortSignal.timeout(45000),
        });
        const text = await result.text();
        if (text.length > 5_000_000)
          throw new Error(
            'Matching response exceeded the 5 MB authoring limit.',
          );
        try {
          response = JSON.parse(text);
        } catch {
          throw new Error(
            `Matching service unavailable (HTTP ${result.status}); retry later. Cached results are retained.`,
          );
        }
        if (!['Ok', 'NoMatch', 'NoSegment'].includes(response.code))
          throw new Error(
            `Matching service rejected the request: ${response.code}. No shortcut will be substituted.`,
          );
        writeFileSync(
          file,
          `${JSON.stringify({ request, fetchedAt: new Date().toISOString(), response })}\n`,
        );
      }
      const checked = validateMatch(chunk, response);
      checks.push(checked);
      console.log(
        `  ${chunk.index + 1}/${chunks.length}: ${checked.accepted ? 'shape checks passed' : `REVIEW — ${checked.reason}`}`,
      );
    }
    const route = mergeMatches(
      line.category,
      item.label,
      item.color,
      line.coordinates,
      checks,
      nearestPlace(line.coordinates[0]!),
      nearestPlace(line.coordinates.at(-1)!),
      notes[line.category] ?? [],
    );
    routes.push(route);
    console.log(
      `${line.category}: ${route.steps.length} steps, ${route.status}.`,
    );
  }
  const saved: SavedDirections = {
    version: DIRECTIONS_VERSION,
    fingerprint: directionsFingerprint(tour.kml, legend, notes),
    generatedAt: new Date().toISOString(),
    source: endpoint.href,
    routes,
  };
  writeFileSync(
    resolve(directory, 'manifest.json'),
    `${JSON.stringify(saved, null, 2)}\n`,
  );
  readSavedDirections(tour.id, tour.kml, legend, notes);
  console.log(
    `Saved ${tour.id} drafts. Organizer review is required; original KML is unchanged.`,
  );
}
