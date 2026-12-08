import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Coordinate, LegendItem } from './tours';
import { formatDrivingDistance } from './route-geometry.ts';

export const DIRECTIONS_VERSION = 1;
export interface DraftStep {
  instruction: string;
  note: string;
  coordinate: Coordinate | null;
  progressMeters: number;
  distanceMeters: number;
  type: string;
}
export interface DraftRoute {
  category: string;
  label: string;
  color: string;
  status: 'draft' | 'needs-review';
  distanceMeters: number;
  warnings: string[];
  steps: DraftStep[];
  checks: {
    chunk: number;
    accepted: boolean;
    reason: string;
    confidence?: number;
    deviationMeters?: number;
  }[];
}
export interface SavedDirections {
  version: number;
  fingerprint: string;
  generatedAt: string;
  source: string;
  routes: DraftRoute[];
}
export function directionsFingerprint(
  kml: string,
  legend: LegendItem[],
  notes: Record<string, string[]>,
) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        version: DIRECTIONS_VERSION,
        kml,
        legend: legend.map(({ id, label, color, lineStyle }) => ({
          id,
          label,
          color,
          lineStyle,
        })),
        notes,
      }),
    )
    .digest('hex');
}
export function readSavedDirections(
  tourId: string,
  kml: string,
  legend: LegendItem[],
  notes: Record<string, string[]> = {},
  root = process.cwd(),
): SavedDirections {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tourId))
    throw new Error('Invalid directions tour ID.');
  const file = resolve(root, `data/directions/${tourId}/manifest.json`);
  const hint = `Run make directions TOUR=${tourId}, review the drafts, then make maps TOUR=${tourId}.`;
  if (!existsSync(file))
    throw new Error(`Missing generated directions for ${tourId}. ${hint}`);
  const data = JSON.parse(readFileSync(file, 'utf8')) as SavedDirections;
  if (
    data.version !== DIRECTIONS_VERSION ||
    data.fingerprint !== directionsFingerprint(kml, legend, notes) ||
    !Array.isArray(data.routes) ||
    !data.routes.length
  ) {
    throw new Error(`Stale generated directions for ${tourId}. ${hint}`);
  }
  for (const route of data.routes) {
    if (
      !legend.some((item) => item.id === route.category) ||
      !['draft', 'needs-review'].includes(route.status) ||
      !Array.isArray(route.steps) ||
      !route.steps.length ||
      !Array.isArray(route.warnings)
    ) {
      throw new Error(`Invalid generated route for ${tourId}. ${hint}`);
    }
    let progress = -1;
    for (const step of route.steps) {
      if (
        !step.instruction ||
        !Number.isFinite(step.progressMeters) ||
        step.progressMeters < progress ||
        !Number.isFinite(step.distanceMeters) ||
        step.distanceMeters < 0 ||
        (step.coordinate &&
          (step.coordinate.length !== 2 ||
            !step.coordinate.every(Number.isFinite) ||
            Math.abs(step.coordinate[0]) > 90 ||
            Math.abs(step.coordinate[1]) > 180))
      ) {
        throw new Error(`Invalid generated step for ${tourId}. ${hint}`);
      }
      progress = step.progressMeters;
    }
  }
  return data;
}

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ]!,
  );

export function directionsMarkup(data: SavedDirections): string {
  return `<div class="generated-directions">
<h2>Draft turn-by-turn directions</h2>
<p class="directions-review-notice"><strong>DRAFT — organizer review required.</strong> Automatically generated using OpenStreetMap/OSRM and checked against the saved KML, not field-verified. Confirm street names, access restrictions, entrances, and parking. Any missing or uncertain section is marked below. Do not treat this as an approved route sheet.</p>
${data.routes
  .map(
    (
      route,
    ) => `<section class="route-leg generated-route" data-direction-route="${escape(route.category)}" data-route-category="${escape(route.category)}" data-route-color="${escape(route.color)}">
<h2>${escape(route.label)} — ${route.status === 'needs-review' ? 'NEEDS REVIEW' : 'DRAFT'}</h2>
<p class="generated-route-summary">Approx. ${(route.distanceMeters / 1609.344).toFixed(1)} mi along the saved KML. ${route.status === 'needs-review' ? 'Some steps need organizer clarification; review the warnings and marked steps.' : 'Matching checks passed; organizer approval is still required.'}</p>
<ul class="direction-warnings">${route.warnings.map((warning) => `<li>${escape(warning)}</li>`).join('')}</ul>
<div class="route-print-actions">
<button type="button" class="button button-outline" data-print-route="${escape(route.category)}">Print this route</button>
<button type="button" class="button button-outline" data-print-route="${escape(route.category)}" data-with-turn-maps>Print this route with turn maps</button>
</div>
<ol class="turn-list">${route.steps
      .map((step) => {
        const title = `${step.type === 'depart' || step.type === 'gap' ? '' : step.distanceMeters < 12 ? 'At this point: ' : `After ${formatDrivingDistance(step.distanceMeters)}: `}${step.instruction}`;
        const content = `<strong>${escape(title)}</strong>${step.note ? `<span>${escape(step.note)}</span>` : ''}`;
        return `<li>${step.coordinate ? `<button type="button" class="turn-step" data-turn data-lat="${step.coordinate[0]}" data-lng="${step.coordinate[1]}">${content}</button>` : `<div class="turn-step direction-gap">${content}</div>`}</li>`;
      })
      .join('\n')}</ol></section>`,
  )
  .join('\n')}
<p class="directions-attribution">Routing/matching: OSRM via FOSSGIS · Road data © OpenStreetMap contributors · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Report a map issue</a>. Cached authoring results; current closures and event access are not guaranteed.</p>
</div>`;
}
