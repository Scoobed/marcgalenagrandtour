import type { TurnStep } from '../../src/lib/turns.ts';
import type { RouteData } from '../../src/lib/kml.ts';

export interface Road {
  type: string;
  id: number;
  tags?: { highway?: string; name?: string; ref?: string };
  geometry?: { lat: number; lon: number }[];
}
export type Frame = [number, number, number, number];
const WIDTH = 600;
const HEIGHT = 220;
function clipSegment(a: number[], b: number[]): [number[], number[]] | null {
  let start = 0;
  let end = 1;
  for (const [axis, limit] of [
    [0, WIDTH],
    [1, HEIGHT],
  ] as const) {
    const delta = b[axis]! - a[axis]!;
    if (delta === 0) {
      if (a[axis]! < 0 || a[axis]! > limit) return null;
      continue;
    }
    const low = (0 - a[axis]!) / delta;
    const high = (limit - a[axis]!) / delta;
    start = Math.max(start, Math.min(low, high));
    end = Math.min(end, Math.max(low, high));
  }
  if (start > end) return null;
  return [
    [a[0]! + start * (b[0]! - a[0]!), a[1]! + start * (b[1]! - a[1]!)],
    [a[0]! + end * (b[0]! - a[0]!), a[1]! + end * (b[1]! - a[1]!)],
  ];
}
const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[character]!,
  );

export function turnFrame(step: TurnStep): Frame {
  if (!step.coordinate)
    throw new Error('Cannot frame a turn without coordinates.');
  const [lat, lng] = step.coordinate;
  if (Math.abs(lat) > 85)
    throw new Error(
      'Close-up framing currently supports latitudes between 85°S and 85°N.',
    );
  const latitude = step.radius / 111320;
  const longitude =
    (step.radius * WIDTH) / HEIGHT / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lat - latitude, lng - longitude, lat + latitude, lng + longitude];
}
export const frameKey = (frame: Frame) =>
  frame.map((value) => value.toFixed(6)).join(',');

export function renderTurnSVG(
  step: TurnStep,
  roads: Road[],
  route: RouteData,
): string {
  const [south, west, north, east] = turnFrame(step);
  const project = (lat: number, lng: number) => [
    ((lng - west) / (east - west)) * WIDTH,
    ((north - lat) / (north - south)) * HEIGHT,
  ];
  const path = (points: number[][]) =>
    points
      .map(
        (point, index) =>
          `${index ? 'L' : 'M'}${point[0]!.toFixed(2)},${point[1]!.toFixed(2)}`,
      )
      .join(' ');
  const inside = (lat: number, lng: number) =>
    lat >= south && lat <= north && lng >= west && lng <= east;
  const relevant = roads.filter(
    (road) =>
      road.geometry &&
      road.geometry.length >= 2 &&
      Math.min(...road.geometry.map((point) => point.lat)) <= north &&
      Math.max(...road.geometry.map((point) => point.lat)) >= south &&
      Math.min(...road.geometry.map((point) => point.lon)) <= east &&
      Math.max(...road.geometry.map((point) => point.lon)) >= west,
  );
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="title desc">`,
    `<title id="title">${escape(step.leg)} · Turn ${step.legNumber}: ${escape(step.title)}</title>`,
    `<desc id="desc">North-up OpenStreetMap street diagram. The highlighted circle is ${step.location === 'estimated' ? 'an approximate maneuver area derived from document distances, not a verified intersection' : 'the supplied turn coordinate'}. Colored arrows follow the saved route; no route has been recalculated.</desc>`,
    '<defs><clipPath id="frame"><rect width="600" height="220"/></clipPath></defs>',
    '<rect width="600" height="220" fill="#f4f1e7"/>',
    '<g clip-path="url(#frame)" stroke-linecap="round" stroke-linejoin="round">',
  ];
  for (const road of relevant) {
    const major = /^(motorway|trunk|primary|secondary|tertiary)/.test(
      road.tags?.highway ?? '',
    );
    parts.push(
      `<path d="${path(road.geometry!.map((point) => project(point.lat, point.lon)))}" fill="none" stroke="#b5b2a9" stroke-width="${major ? 11 : 7}"/>`,
    );
    parts.push(
      `<path d="${path(road.geometry!.map((point) => project(point.lat, point.lon)))}" fill="none" stroke="${major ? '#fff6c8' : '#fff'}" stroke-width="${major ? 8 : 4}"/>`,
    );
  }
  for (const line of route.lines.filter(
    (line) => !step.category || line.category === step.category,
  )) {
    const points = line.coordinates.map((point) => project(point[0], point[1]));
    const color =
      step.color ?? (line.category === 'return' ? '#245c9a' : '#a61c24');
    parts.push(
      `<path d="${path(points)}" fill="none" stroke="#fff" stroke-width="7"/>`,
    );
    parts.push(
      `<path d="${path(points)}" fill="none" stroke="${color}" stroke-width="4"/>`,
    );
    // Direction arrows use the stored point order, not a routing API.
    let untilArrow = 45;
    for (let index = 1; index < points.length; index++) {
      const segment = clipSegment(points[index - 1]!, points[index]!);
      if (!segment) {
        untilArrow = 45;
        continue;
      }
      const [a, b] = segment;
      const distance = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
      if (!distance) continue;
      while (untilArrow <= distance) {
        const x = a[0]! + (untilArrow / distance) * (b[0]! - a[0]!);
        const y = a[1]! + (untilArrow / distance) * (b[1]! - a[1]!);
        const angle =
          (Math.atan2(b[1]! - a[1]!, b[0]! - a[0]!) * 180) / Math.PI;
        if (Math.hypot(x - WIDTH / 2, y - HEIGHT / 2) > 25)
          parts.push(
            `<path d="M-7-5 2 0-7 5" fill="none" stroke="${color}" stroke-width="3" transform="translate(${x},${y}) rotate(${angle})"/>`,
          );
        untilArrow += 90;
      }
      untilArrow -= distance;
    }
  }
  const labels = new Set<string>();
  const occupied: number[][] = [
    [275, 85, 325, 135],
    [550, 0, 600, 65],
    [0, 165, 95, 202],
  ];
  if (step.location === 'estimated') occupied.push([0, 0, 510, 24]);
  const ordered = [...relevant].sort(
    (a, b) =>
      Number(
        /^(motorway|trunk|primary|secondary|tertiary)/.test(
          b.tags?.highway ?? '',
        ),
      ) -
      Number(
        /^(motorway|trunk|primary|secondary|tertiary)/.test(
          a.tags?.highway ?? '',
        ),
      ),
  );
  for (const road of ordered) {
    const label = road.tags?.ref ?? road.tags?.name;
    if (!label || labels.has(label) || labels.size >= 5) continue;
    const point = road.geometry!.filter((point) =>
      inside(point.lat, point.lon),
    )[
      Math.floor(
        road.geometry!.filter((point) => inside(point.lat, point.lon)).length /
          2,
      )
    ];
    if (!point) continue;
    const [x, y] = project(point.lat, point.lon);
    const halfWidth = label.length * 3.6 + 5;
    if (x! - halfWidth < 6 || x! + halfWidth > WIDTH - 6) continue;
    for (const offset of [-12, 18, -28, 34]) {
      const baseline = y! + offset;
      const box = [x! - halfWidth, baseline - 13, x! + halfWidth, baseline + 4];
      if (
        baseline < 20 ||
        baseline > 185 ||
        occupied.some(
          (other) =>
            box[0]! < other[2]! &&
            box[2]! > other[0]! &&
            box[1]! < other[3]! &&
            box[3]! > other[1]!,
        )
      )
        continue;
      parts.push(
        `<text x="${x}" y="${baseline}" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#302a22" stroke="#f4f1e7" stroke-width="4" paint-order="stroke">${escape(label)}</text>`,
      );
      labels.add(label);
      occupied.push(box);
      break;
    }
  }
  parts.push('</g>');
  if (step.location === 'estimated')
    parts.push(
      '<rect width="510" height="22" fill="#fff" fill-opacity=".95"/><text x="8" y="15" font-family="sans-serif" font-size="11" fill="#763a13">APPROXIMATE MANEUVER AREA — VERIFY LOCATION</text>',
    );
  parts.push(
    '<circle cx="300" cy="110" r="13" fill="#fff1a8" fill-opacity=".8" stroke="#181d1b" stroke-width="2"/><circle cx="300" cy="110" r="4" fill="#181d1b"/>',
  );
  parts.push(
    '<path d="M574 42V12m-5 8 5-8 5 8" fill="none" stroke="#222" stroke-width="2"/><text x="574" y="55" text-anchor="middle" font-family="sans-serif" font-size="12">N</text>',
  );
  const scaleMeters = step.radius < 200 ? 50 : step.radius > 750 ? 250 : 100;
  const scalePixels = (scaleMeters / (step.radius * 2)) * HEIGHT;
  parts.push(
    `<path d="M18 190v7h${scalePixels}v-7" fill="none" stroke="#222" stroke-width="2"/><text x="18" y="186" font-family="sans-serif" font-size="11">${scaleMeters} m</text>`,
  );
  parts.push(
    '<rect x="0" y="203" width="600" height="17" fill="#fff" fill-opacity=".9"/><text x="7" y="215" font-family="sans-serif" font-size="10">© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright</text>',
  );
  parts.push('</svg>');
  return parts.join('\n');
}
