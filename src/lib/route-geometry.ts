import type { Coordinate } from './tours';

export function distanceMeters(a: Coordinate, b: Coordinate): number {
  const radians = Math.PI / 180;
  const deltaLat = (b[0] - a[0]) * radians;
  const deltaLng = (b[1] - a[1]) * radians;
  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(a[0] * radians) *
      Math.cos(b[0] * radians) *
      Math.sin(deltaLng / 2) ** 2;
  return (
    6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
  );
}

export function cumulativeDistances(points: Coordinate[]): number[] {
  const result = [0];
  for (let i = 1; i < points.length; i++)
    result.push(result[i - 1]! + distanceMeters(points[i - 1]!, points[i]!));
  return result;
}

function segmentProjection(point: Coordinate, a: Coordinate, b: Coordinate) {
  const latitude = (((point[0] + a[0] + b[0]) / 3) * Math.PI) / 180;
  const scaleX = 111320 * Math.cos(latitude);
  const x = (point[1] - a[1]) * scaleX;
  const y = (point[0] - a[0]) * 111320;
  const dx = (b[1] - a[1]) * scaleX;
  const dy = (b[0] - a[0]) * 111320;
  const fraction =
    dx || dy
      ? Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy)))
      : 0;
  return {
    fraction,
    distance: Math.hypot(x - fraction * dx, y - fraction * dy),
  };
}

export function projectToLine(
  point: Coordinate,
  line: Coordinate[],
  minimumProgress = 0,
) {
  const cumulative = cumulativeDistances(line);
  const candidates = line
    .slice(1)
    .map((b, index) => {
      const projection = segmentProjection(point, line[index]!, b);
      return {
        distance: projection.distance,
        progress:
          cumulative[index]! +
          projection.fraction * (cumulative[index + 1]! - cumulative[index]!),
      };
    })
    .filter((candidate) => candidate.progress >= minimumProgress - 2);
  candidates.sort((a, b) =>
    Math.abs(a.distance - b.distance) < 0.5
      ? a.progress - b.progress
      : a.distance - b.distance,
  );
  return candidates[0] ?? { distance: Infinity, progress: minimumProgress };
}

export function simplifyIndices(points: Coordinate[], tolerance = 8): number[] {
  if (points.length < 2)
    throw new Error('A route requires at least two source coordinates.');
  function simplify(start: number, end: number): number[] {
    let furthest = -1;
    let distance = tolerance;
    for (let index = start + 1; index < end; index++) {
      const current = segmentProjection(
        points[index]!,
        points[start]!,
        points[end]!,
      ).distance;
      if (current > distance) {
        distance = current;
        furthest = index;
      }
    }
    return furthest < 0
      ? [start, end]
      : [...simplify(start, furthest).slice(0, -1), ...simplify(furthest, end)];
  }
  return [...new Set(simplify(0, points.length - 1))];
}

export interface TraceChunk {
  index: number;
  startIndex: number;
  endIndex: number;
  points: Coordinate[];
  source: Coordinate[];
  offset: number;
  ownerStart: number;
  ownerEnd: number;
}

export function traceChunks(
  points: Coordinate[],
  size = 10,
  overlap = 3,
): TraceChunk[] {
  if (size < 4 || overlap < 2 || overlap >= size)
    throw new Error('Invalid trace chunk size/overlap.');
  const indices = simplifyIndices(points);
  const cumulative = cumulativeDistances(points);
  const windows: { start: number; end: number }[] = [];
  for (let start = 0; start < indices.length - 1;) {
    const end = Math.min(start + size - 1, indices.length - 1);
    windows.push({ start, end });
    if (end === indices.length - 1) break;
    start = end - overlap + 1;
  }
  return windows.map((window, index) => {
    const previous = windows[index - 1];
    const next = windows[index + 1];
    const startIndex = indices[window.start]!;
    const endIndex = indices[window.end]!;
    return {
      index,
      startIndex,
      endIndex,
      points: indices
        .slice(window.start, window.end + 1)
        .map((i) => points[i]!),
      source: points.slice(startIndex, endIndex + 1),
      offset: cumulative[startIndex]!,
      ownerStart: previous
        ? cumulative[indices[Math.floor((previous.end + window.start) / 2)]!]!
        : 0,
      ownerEnd: next
        ? cumulative[indices[Math.floor((window.end + next.start) / 2)]!]!
        : cumulative.at(-1)!,
    };
  });
}

export function sampleLine(points: Coordinate[], spacing = 20): Coordinate[] {
  const samples: Coordinate[] = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const count = Math.max(1, Math.ceil(distanceMeters(a, b) / spacing));
    for (let j = 1; j <= count; j++)
      samples.push([
        a[0] + ((b[0] - a[0]) * j) / count,
        a[1] + ((b[1] - a[1]) * j) / count,
      ]);
    if (samples.length > 2000)
      throw new Error(
        'Trace section is too large for bounded geometry validation.',
      );
  }
  return samples;
}

export function discreteFrechet(a: Coordinate[], b: Coordinate[]): number {
  let previous = new Float64Array(b.length).fill(Infinity);
  for (let i = 0; i < a.length; i++) {
    const current = new Float64Array(b.length).fill(Infinity);
    for (let j = 0; j < b.length; j++) {
      const before =
        i === 0 && j === 0
          ? 0
          : Math.min(
              previous[j]!,
              j ? previous[j - 1]! : Infinity,
              j ? current[j - 1]! : Infinity,
            );
      current[j] = Math.max(distanceMeters(a[i]!, b[j]!), before);
    }
    previous = current;
  }
  return previous.at(-1) ?? Infinity;
}

export function formatDrivingDistance(meters: number): string {
  if (meters < 12) return 'at this point';
  if (meters < 160.9344)
    return `${Math.max(25, Math.round((meters * 3.28084) / 25) * 25)} ft`;
  return `${(meters / 1609.344).toFixed(1)} mi`;
}
