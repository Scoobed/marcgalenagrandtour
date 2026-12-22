import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import type { RouteData } from '../../src/lib/kml.ts';
import type { Coordinate, LegendItem } from '../../src/lib/tours.ts';
import {
  cumulativeDistances,
  projectToLine,
} from '../../src/lib/route-geometry.ts';
import {
  fieldRouteCorrections,
  omittedInboundParagraphs,
  omittedOutboundParagraphs,
} from './field-route-corrections.ts';

export interface ProvidedStep {
  instruction: string;
  sourceText?: string;
  distanceAfter: string | null;
  paragraph: number;
}
export interface ProvidedLeg {
  address: string;
  summary: string;
  steps: ProvidedStep[];
}
export interface ProvidedRoute {
  category: string;
  heading: string;
  summary: string;
  destination?: string;
  legs: ProvidedLeg[];
  correctionNote?: string;
  sourceSummary?: string;
}
export interface ProvidedDirections {
  version: number;
  document: string;
  documentSha256: string;
  routes: ProvidedRoute[];
}
export interface LocatedStep extends ProvidedStep {
  coordinate: Coordinate | null;
  progress: number | null;
  radius: number;
  review: string;
  legAddress: string;
}
export const PROVIDED_START = '<!-- BEGIN PROVIDED DIRECTIONS -->';
export const PROVIDED_END = '<!-- END PROVIDED DIRECTIONS -->';

// Reviewed source-waypoint aliases for the document's leg-start addresses.
// These anchors locate approximate areas, not independently verified turns.
const anchorNames: Record<string, string[]> = {
  'outbound-1': [
    'DeSoto House Hotel, South Main Street, Galena, IL',
    '216 S Commerce St, Galena, IL 61036, USA',
  ],
  'outbound-2': [
    'DeSoto House Hotel, South Main Street, Galena, IL',
    '10 N Grandview Ave, Dubuque, IA 52001, USA',
  ],
  'outbound-3': [
    'DeSoto House Hotel, South Main Street, Galena, IL',
    'Dyersville',
  ],
  'inbound-1': [
    'Field of Dreams Movie Site',
    'Dyersville',
    '24245 E Pleasant Grove Rd, Epworth, IA 52045, USA',
    'New Melleray Abbey',
  ],
  'inbound-2': ['110 11th St NE, Dyersville, IA 52040, USA'],
  'inbound-3': ['Dyersville'],
};

export function providedDistance(value: string): number {
  const match = /^([\d,]+(?:\.\d+)?) (mi|ft)$/.exec(value);
  if (!match) throw new Error(`Invalid document distance: ${value}`);
  const meters =
    Number(match[1]!.replaceAll(',', '')) *
    (match[2] === 'mi' ? 1609.344 : 0.3048);
  if (!Number.isFinite(meters) || meters < 0)
    throw new Error('Invalid document distance.');
  return meters;
}

export function coordinateAt(
  points: Coordinate[],
  progress: number,
): Coordinate {
  const cumulative = cumulativeDistances(points);
  if (
    points.length < 2 ||
    !Number.isFinite(progress) ||
    progress < 0 ||
    progress > cumulative.at(-1)!
  )
    throw new Error('Requested position is outside the source route.');
  const index = Math.max(
    1,
    cumulative.findIndex((distance) => distance >= progress),
  );
  const a = points[index - 1]!;
  const b = points[index]!;
  const length = cumulative[index]! - cumulative[index - 1]!;
  const fraction = length ? (progress - cumulative[index - 1]!) / length : 0;
  return [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction];
}

export function positionProvidedLeg(
  leg: ProvidedLeg,
  points: Coordinate[],
  start: number,
  end: number,
  calibrateToNextAnchor: boolean,
  anchorDistance = 0,
): LocatedStep[] {
  const total = cumulativeDistances(points).at(-1)!;
  if (start < 0 || end <= start || end > total + 0.01)
    throw new Error('Invalid source leg boundaries.');
  const docLength = leg.steps.reduce(
    (sum, step) =>
      sum + (step.distanceAfter ? providedDistance(step.distanceAfter) : 0),
    0,
  );
  const sourceLength = end - start;
  const residual = Math.abs(sourceLength - docLength);
  const mismatch =
    anchorDistance > 150 ||
    (calibrateToNextAnchor
      ? residual > Math.max(150, sourceLength * 0.02)
      : residual > Math.max(800, sourceLength * 0.02));
  const factor =
    calibrateToNextAnchor && docLength > 0 ? sourceLength / docLength : 1;
  const radius = Math.min(
    750,
    Math.max(300, Math.ceil((150 + residual) / 50) * 50),
  );
  let distance = 0;
  let known = true;
  return leg.steps.map((step, index) => {
    const progress = start + distance * factor;
    const valid =
      known && !mismatch && progress <= end + 1 && progress <= total;
    const result: LocatedStep = {
      ...step,
      legAddress: leg.address,
      coordinate: valid ? coordinateAt(points, progress) : null,
      progress: valid ? progress : null,
      radius,
      review: valid
        ? 'Approximate map area; verify the maneuver.'
        : 'LOCATION REVIEW REQUIRED: source distances or anchors do not locate this maneuver reliably.',
    };
    if (step.distanceAfter) distance += providedDistance(step.distanceAfter);
    else if (index < leg.steps.length - 1) known = false;
    return result;
  });
}

export function sourceRoutePoints(
  source: string,
): Map<string, { name: string; coordinate: Coordinate }[]> {
  const dom = new JSDOM('');
  try {
    const xml = new dom.window.DOMParser().parseFromString(
      source,
      'application/xml',
    );
    const result = new Map<
      string,
      { name: string; coordinate: Coordinate }[]
    >();
    for (const folder of Array.from(
      xml.getElementsByTagNameNS('*', 'Folder'),
    )) {
      const name =
        Array.from(folder.children).find((node) => node.localName === 'name')
          ?.textContent ?? '';
      const match = /^(Outbound|Inbound) - Option #([1-3])/.exec(name);
      if (!match) continue;
      result.set(
        `${match[1]!.toLowerCase()}-${match[2]}`,
        Array.from(folder.getElementsByTagNameNS('*', 'Placemark'))
          .filter(
            (node) => node.getElementsByTagNameNS('*', 'Point').length > 0,
          )
          .map((node) => {
            const point = node.getElementsByTagNameNS('*', 'Point')[0]!;
            const values = point
              .getElementsByTagNameNS('*', 'coordinates')[0]!
              .textContent!.trim()
              .split(',')
              .map(Number);
            return {
              name: node
                .getElementsByTagNameNS('*', 'name')[0]!
                .textContent!.trim(),
              coordinate: [values[1]!, values[0]!] as Coordinate,
            };
          }),
      );
    }
    return result;
  } finally {
    dom.window.close();
  }
}

export function locateProvidedRoutes(
  data: ProvidedDirections,
  route: RouteData,
  original: string,
) {
  if (data.version !== 1 || !/^[a-f0-9]{64}$/.test(data.documentSha256))
    throw new Error('Invalid provided-directions source metadata.');
  const waypoints = sourceRoutePoints(original);
  if (
    data.routes.length !== 6 ||
    new Set(data.routes.map((item) => item.category)).size !== 6
  )
    throw new Error('Expected six distinct provided route instruction lists.');
  return data.routes.map((sourceItem) => {
    const omitted =
      sourceItem.category === 'inbound-1'
        ? omittedInboundParagraphs
        : sourceItem.category === 'outbound-2'
          ? omittedOutboundParagraphs
          : undefined;
    const correction = fieldRouteCorrections.find(
      (item) => item.category === sourceItem.category,
    );
    const item: ProvidedRoute = {
      ...sourceItem,
      legs: sourceItem.legs.map((leg) => ({
        ...leg,
        steps: leg.steps.filter((step) => {
          const expected = omitted?.get(step.paragraph);
          if (!expected) return true;
          if (!step.instruction.startsWith(expected))
            throw new Error(
              `Review the corrected source paragraph ${step.paragraph}.`,
            );
          return false;
        }),
      })),
    };
    if (omitted) {
      const removed = sourceItem.legs
        .flatMap((leg) => leg.steps)
        .filter((step) => omitted.has(step.paragraph));
      if (removed.length !== omitted.size)
        throw new Error(
          `Expected ${omitted.size} original excursion instructions before correcting ${sourceItem.category}.`,
        );
    }
    const line = route.lines.find((line) => line.category === item.category);
    const names = anchorNames[item.category];
    if (!line || !names || names.length !== item.legs.length)
      throw new Error(`Review source leg anchors for ${item.category}.`);
    let minimum = 0;
    const anchors = names.map((name) => {
      const point = waypoints
        .get(item.category)
        ?.find((point) => point.name === name);
      if (!point) throw new Error(`Missing source anchor ${name}`);
      const projection = projectToLine(
        point.coordinate,
        line.coordinates,
        minimum,
      );
      if (!Number.isFinite(projection.distance))
        throw new Error(`Cannot project anchor ${name}`);
      minimum = projection.progress + 0.01;
      return projection;
    });
    const total = cumulativeDistances(line.coordinates).at(-1)!;
    if (correction) {
      item.sourceSummary = sourceItem.summary;
      item.summary = `${(total / 1609.344).toFixed(1)} mi along the corrected KML; travel time requires confirmation`;
      item.correctionNote = correction.reason;
    }
    return {
      ...item,
      steps: item.legs.flatMap((leg, index) =>
        positionProvidedLeg(
          leg,
          line.coordinates,
          anchors[index]!.progress,
          anchors[index + 1]?.progress ?? total,
          index < item.legs.length - 1,
          Math.max(anchors[index]!.distance, anchors[index + 1]?.distance ?? 0),
        ),
      ),
    };
  });
}

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );

export function providedMarkup(
  data: ProvidedDirections,
  route: RouteData,
  original: string,
  legend: LegendItem[],
): string {
  const located = locateProvidedRoutes(data, route, original);
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        method: 'anchored-document-distances-v1',
        data,
        route,
        original,
        legend,
      }),
    )
    .digest('hex');
  return `${PROVIDED_START}
<div class="generated-directions provided-directions" data-provided-fingerprint="${fingerprint}">
<h2>Driving instructions from your document</h2>
<p class="directions-review-notice"><strong>MAP LOCATIONS ARE APPROXIMATE — REVIEW REQUIRED.</strong> Instructions are based on ${escape(data.document)}, with the requested removal of unintended route reversals. Original exports remain archived. Map centers use document distances along the corrected KML and source-waypoint anchors; they are not surveyed intersections. Distances below follow each maneuver. Confirm entrances, forks and current restrictions before travel.</p>
${located
  .map((item) => {
    const entry = legend.find((entry) => entry.id === item.category)!;
    return `<section class="route-leg generated-route provided-route" id="directions-${item.category}" data-direction-route="${item.category}" data-route-category="${item.category}" data-route-color="${entry.color}">
<h2>${escape(entry.label)} · Provided directions</h2>
<p class="generated-route-summary">${escape(item.summary)} — ${item.correctionNote ? 'source-line estimate; the old document travel-time estimate is withdrawn' : 'document estimate, not live traffic'}. Start: ${escape(item.legs[0]!.address)}.</p>
${item.correctionNote ? `<p class="directions-review-notice"><strong>ROUTE CORRECTION:</strong> ${escape(item.correctionNote)}</p>` : ''}
${item.category === 'inbound-2' || item.category === 'inbound-3' ? '<p class="generated-route-summary"><strong>Starts in Dyersville, not at Field of Dreams.</strong> No connector from the movie site is supplied.</p>' : ''}
<div class="route-print-actions">
<button type="button" class="button button-outline" data-print-route="${item.category}" data-with-directions>Print these directions</button>
<button type="button" class="button button-outline" data-print-route="${item.category}" data-with-directions data-with-turn-maps>Print directions with turn maps</button>
</div>
<ol class="turn-list">${item.steps
      .map((step) => {
        const [title, ...notes] = step.instruction.split(/\n+/);
        const note = [
          ...notes,
          step.distanceAfter
            ? `Continue for ${step.distanceAfter}.`
            : 'Following distance not supplied.',
          /U-turn/i.test(step.instruction)
            ? 'REVIEW U-TURN: confirm a safe legal turnaround.'
            : '',
          step.review,
        ]
          .filter(Boolean)
          .join(' ');
        const content = `<strong>${escape(title!)}</strong><span>${escape(note)}</span>`;
        return `<li>${
          step.coordinate
            ? `<button type="button" class="turn-step" data-turn data-lat="${step.coordinate[0].toFixed(7)}" data-lng="${step.coordinate[1].toFixed(7)}" data-map-radius="${step.radius}" data-map-location="estimated">${content}</button>`
            : `<div class="turn-step direction-gap">${content}</div>`
        }</li>`;
      })
      .join('\n')}</ol></section>`;
  })
  .join('\n')}
<p class="directions-attribution">Provided document estimates are not current travel guarantees. Circle = approximate maneuver area, not a verified intersection. Street diagrams © OpenStreetMap contributors (ODbL); arrows follow only the selected source route. Unresolved locations retain review cards.</p>
</div>
${PROVIDED_END}`.replace(/\n{3,}/g, '\n\n');
}
