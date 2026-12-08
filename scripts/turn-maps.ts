import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTours, readKML } from './lib/tours.ts';
import {
  extractTurns,
  readTurnMapManifest,
  turnFingerprint,
  turnMapDirectory,
  TURN_MAP_VERSION,
} from '../src/lib/turns.ts';
import {
  frameKey,
  renderTurnSVG,
  turnFrame,
  type Road,
} from './lib/turn-svg.ts';

const { values } = parseArgs({
  options: {
    tour: { type: 'string' },
    check: { type: 'boolean' },
    refresh: { type: 'boolean' },
  },
});
const tours = loadTours().filter(
  (tour) =>
    tour.data.turnMapAppendix && (!values.tour || tour.id === values.tour),
);
if (values.tour && !tours.length)
  throw new Error(
    `No appendix-enabled tour named ${values.tour}. Set turnMapAppendix: true in its Markdown.`,
  );
for (const tour of tours) {
  const steps = extractTurns(tour.body);
  const route = readKML(tour.kml, tour.data.legendItems);
  for (const step of steps) {
    if (
      step.category &&
      !route.lines.some((line) => line.category === step.category)
    ) {
      throw new Error(
        `${tour.id} ${step.id}: no saved route line has category "${step.category}". Match data-route-category to the KML or omit it to show all lines.`,
      );
    }
  }
  if (!steps.length)
    throw new Error(
      `${tour.id}: add reviewed directions before enabling turnMapAppendix.`,
    );
  if (values.check) {
    readTurnMapManifest(tour.id, steps, tour.kml);
    console.log(
      `${tour.id}: ${steps.length} turn cards and local maps are current.`,
    );
    continue;
  }
  const frames = [
    ...new Set(
      steps
        .filter((step) => step.coordinate)
        .map((step) => frameKey(turnFrame(step))),
    ),
  ];
  const cachePath = resolve(`data/turn-maps/${tour.id}.osm.json`);
  let cache: {
    frames: string[];
    elements: Road[];
    source: string;
    retrievedAt: string;
  } = existsSync(cachePath)
    ? JSON.parse(readFileSync(cachePath, 'utf8'))
    : { frames: [], elements: [], source: '', retrievedAt: '' };
  const missing = frames.filter(
    (frame) => values.refresh || !cache.frames.includes(frame),
  );
  if (missing.length) {
    const url =
      process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
    if (new URL(url).protocol !== 'https:')
      throw new Error('OVERPASS_URL must use HTTPS.');
    // One small-area union request, only on an explicit authoring command.
    const query = `[out:json][timeout:40];(${missing
      .map(
        (frame) =>
          `way["highway"]["highway"!~"^(footway|path|steps|cycleway|bridleway|construction|proposed)$"](${frame});`,
      )
      .join('')});out geom;`;
    console.log(
      `${tour.id}: requesting road geometry for ${missing.length} new/changed turn frames (no raster tiles).`,
    );
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'GalenaGrandTour/1.0 (local turn-map authoring)',
      },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok)
      throw new Error(
        `Overpass returned HTTP ${response.status}. Retry make maps later; no generated maps were changed.`,
      );
    const text = await response.text();
    if (text.length > 15_000_000)
      throw new Error(
        'Road extract exceeded the 15 MB authoring limit. Use smaller per-turn map frames.',
      );
    const data = JSON.parse(text) as { elements?: Road[]; remark?: string };
    if (data.remark || !Array.isArray(data.elements))
      throw new Error(
        `Incomplete road extract: ${data.remark ?? 'missing geometry'}`,
      );
    const elements = new Map(
      cache.elements.map((element) => [element.id, element]),
    );
    for (const road of data.elements) {
      if (
        road.type === 'way' &&
        road.geometry?.every(
          (point) => Number.isFinite(point.lat) && Number.isFinite(point.lon),
        )
      )
        elements.set(road.id, road);
    }
    cache = {
      frames: [...new Set([...cache.frames, ...missing])],
      elements: [...elements.values()],
      source: url,
      retrievedAt: new Date().toISOString(),
    };
    mkdirSync(resolve('data/turn-maps'), { recursive: true });
    writeFileSync(cachePath, `${JSON.stringify(cache)}\n`);
  }
  const directory = turnMapDirectory(tour.id);
  mkdirSync(resolve(`public${directory}`), { recursive: true });
  const manifest = {
    version: TURN_MAP_VERSION,
    steps: steps.map((step) => {
      const image = step.coordinate ? `${directory}/${step.id}.svg` : null;
      if (image)
        writeFileSync(
          resolve(`public${image}`),
          renderTurnSVG(step, cache.elements, route),
        );
      return {
        id: step.id,
        fingerprint: turnFingerprint(step, tour.kml),
        image,
      };
    }),
  };
  writeFileSync(
    resolve(`public${directory}/manifest.json`),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  readTurnMapManifest(tour.id, steps, tour.kml);
  console.log(
    `${tour.id}: generated ${steps.filter((step) => step.coordinate).length} local street maps and ${steps.length} cards; missing coordinates are explicit.`,
  );
}
