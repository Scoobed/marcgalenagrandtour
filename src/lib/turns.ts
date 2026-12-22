import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import type { Coordinate } from './tours';

export interface TurnStep {
  id: string;
  number: number;
  legNumber: number;
  leg: string;
  category: string;
  title: string;
  note: string;
  coordinate: Coordinate | null;
  radius: number;
  color?: string;
  location?: 'estimated';
}
export interface TurnMapManifest {
  version: number;
  steps: { id: string; fingerprint: string; image: string | null }[];
}
export const TURN_MAP_VERSION = 2;
const clean = (value: string | null | undefined) =>
  (value ?? '').replace(/\s+/g, ' ').trim();

export function extractTurns(markdown: string): TurnStep[] {
  const dom = new JSDOM(markdown);
  try {
    const counts = new Map<Element | null, number>();
    return Array.from(
      dom.window.document.querySelectorAll('ol.turn-list > li'),
    ).map((item, index) => {
      const node = item.querySelector<HTMLElement>('[data-turn], .turn-step');
      if (!node)
        throw new Error(
          `Direction ${index + 1} needs a data-turn button or .turn-step element.`,
        );
      const section = item.closest('.route-leg');
      const color = section?.getAttribute('data-route-color');
      if (color && !/^#[0-9a-fA-F]{6}$/.test(color))
        throw new Error('Route-map colors must be six-digit hex values.');
      const legNumber = (counts.get(section) ?? 0) + 1;
      counts.set(section, legNumber);
      const lat = node.getAttribute('data-lat');
      const lng = node.getAttribute('data-lng');
      let coordinate: Coordinate | null = null;
      if (lat !== null || lng !== null) {
        if (
          !lat?.trim() ||
          !lng?.trim() ||
          !Number.isFinite(Number(lat)) ||
          !Number.isFinite(Number(lng)) ||
          Math.abs(Number(lat)) > 90 ||
          Math.abs(Number(lng)) > 180
        ) {
          throw new Error(`Direction ${index + 1} has invalid coordinates.`);
        }
        coordinate = [Number(lat), Number(lng)];
      }
      const radius = Number(node.getAttribute('data-map-radius') ?? 250);
      const location = node.getAttribute('data-map-location');
      if (location !== null && location !== 'estimated')
        throw new Error(
          `Direction ${index + 1} has an unknown map-location provenance.`,
        );
      if (!Number.isFinite(radius) || radius < 75 || radius > 1500) {
        throw new Error(
          `Direction ${index + 1}: data-map-radius must be 75–1500 meters.`,
        );
      }
      const strong = node.querySelector('strong');
      const title = clean(strong?.textContent ?? node.textContent);
      const note = strong
        ? Array.from(node.childNodes)
            .filter((child) => child !== strong)
            .map((child) => clean(child.textContent))
            .filter(Boolean)
            .join(' ')
        : '';
      if (!title) throw new Error(`Direction ${index + 1} is empty.`);
      return {
        id: `step-${String(index + 1).padStart(2, '0')}`,
        number: index + 1,
        legNumber,
        leg: clean(section?.querySelector('h2')?.textContent) || 'Directions',
        category: section?.getAttribute('data-route-category') ?? '',
        title,
        note,
        coordinate,
        radius,
        ...(color ? { color } : {}),
        ...(location === 'estimated' ? { location } : {}),
      };
    });
  } finally {
    dom.window.close();
  }
}

export function turnFingerprint(step: TurnStep, kml: string): string {
  return createHash('sha256')
    .update(JSON.stringify({ version: TURN_MAP_VERSION, step, kml }))
    .digest('hex');
}
export function turnMapDirectory(tourId: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tourId))
    throw new Error(
      'Turn-map tour IDs must use lowercase letters, numbers and hyphens.',
    );
  return `/turn-maps/${tourId}`;
}
export function readTurnMapManifest(
  tourId: string,
  steps: TurnStep[],
  kml: string,
  root = process.cwd(),
): TurnMapManifest {
  const directory = turnMapDirectory(tourId);
  const manifestPath = resolve(root, `public${directory}/manifest.json`);
  const hint = `Run make maps TOUR=${tourId} and include the generated assets in your repository.`;
  if (!existsSync(manifestPath))
    throw new Error(`Missing turn maps for ${tourId}. ${hint}`);
  const manifest = JSON.parse(
    readFileSync(manifestPath, 'utf8'),
  ) as TurnMapManifest;
  if (
    manifest.version !== TURN_MAP_VERSION ||
    !Array.isArray(manifest.steps) ||
    manifest.steps.length !== steps.length
  ) {
    throw new Error(`Stale turn-map manifest for ${tourId}. ${hint}`);
  }
  for (const [index, step] of steps.entries()) {
    const entry = manifest.steps[index];
    const expectedImage = step.coordinate
      ? `${directory}/${step.id}.svg`
      : null;
    if (
      !entry ||
      entry.id !== step.id ||
      entry.fingerprint !== turnFingerprint(step, kml) ||
      entry.image !== expectedImage ||
      (entry.image && !existsSync(resolve(root, `public${entry.image}`)))
    ) {
      throw new Error(`Stale or missing map for ${tourId} ${step.id}. ${hint}`);
    }
  }
  return manifest;
}
