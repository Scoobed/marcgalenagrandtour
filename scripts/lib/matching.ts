import type { Coordinate } from '../../src/lib/tours.ts';
import type { DraftRoute, DraftStep } from '../../src/lib/directions.ts';
import {
  cumulativeDistances,
  distanceMeters,
  discreteFrechet,
  projectToLine,
  sampleLine,
  type TraceChunk,
} from '../../src/lib/route-geometry.ts';

export interface Maneuver {
  type: string;
  modifier?: string;
  location: [number, number];
  bearing_after?: number;
  exit?: number;
}
export interface MatchStep {
  name?: string;
  ref?: string;
  maneuver: Maneuver;
  geometry?: { coordinates: [number, number][] };
}
export interface MatchResponse {
  code: string;
  message?: string;
  tracepoints?: ({ distance: number; matchings_index: number } | null)[];
  matchings?: {
    confidence: number;
    geometry: { coordinates: [number, number][] };
    legs: { steps: MatchStep[] }[];
  }[];
}
export interface Candidate {
  progress: number;
  coordinate: Coordinate;
  source: MatchStep;
  margin: number;
}
export interface CheckedChunk {
  chunk: TraceChunk;
  accepted: boolean;
  reason: string;
  confidence?: number;
  deviationMeters?: number;
  candidates: Candidate[];
}

export function validateMatch(
  chunk: TraceChunk,
  response: MatchResponse,
): CheckedChunk {
  const rejected = (reason: string, extra = {}): CheckedChunk => ({
    chunk,
    accepted: false,
    reason,
    candidates: [],
    ...extra,
  });
  if (response.code !== 'Ok')
    return rejected(
      `Matching service: ${response.code}${response.message ? ` — ${response.message}` : ''}.`,
    );
  if (
    !response.tracepoints ||
    response.tracepoints.length !== chunk.points.length ||
    response.tracepoints.some((point) => !point || point.matchings_index !== 0)
  ) {
    return rejected(
      'One or more trace points were dropped or assigned to different matches.',
    );
  }
  const maximumSnap = Math.max(
    ...response.tracepoints.map((point) => point?.distance ?? Infinity),
  );
  if (!Number.isFinite(maximumSnap) || maximumSnap > 15)
    return rejected(
      `Trace snapping exceeded the 15 m review threshold (${maximumSnap.toFixed(1)} m).`,
    );
  if (response.matchings?.length !== 1)
    return rejected('Matching produced gaps or multiple independent paths.');
  const matched = response.matchings[0]!;
  if (!Number.isFinite(matched.confidence) || matched.confidence < 0.75)
    return rejected(`Low matching confidence (${matched.confidence}).`, {
      confidence: matched.confidence,
    });
  if (matched.legs?.length !== 1 || !matched.legs[0]?.steps?.length)
    return rejected(
      'The match did not return one continuous maneuver sequence.',
    );
  if (
    !matched.geometry?.coordinates?.length ||
    matched.geometry.coordinates.some(
      (point) => point.length !== 2 || !point.every(Number.isFinite),
    )
  ) {
    return rejected('The matching response has invalid geometry.');
  }
  const line: Coordinate[] = matched.geometry.coordinates.map(([lng, lat]) => [
    lat,
    lng,
  ]);
  const sourceSamples = sampleLine(chunk.source);
  const matchSamples = sampleLine(line);
  const sourceDeviation = Math.max(
    ...sourceSamples.map((point) => projectToLine(point, line).distance),
  );
  const matchDeviation = Math.max(
    ...matchSamples.map((point) => projectToLine(point, chunk.source).distance),
  );
  const orderedDeviation = discreteFrechet(sourceSamples, matchSamples);
  const deviationMeters = Math.max(
    sourceDeviation,
    matchDeviation,
    orderedDeviation,
  );
  if (deviationMeters > 35) {
    return rejected(
      `Saved and matched routes differ by up to ${deviationMeters.toFixed(1)} m, or their travel order differs.`,
      { confidence: matched.confidence, deviationMeters },
    );
  }
  const candidates: Candidate[] = [];
  let previousProgress = 0;
  for (const step of matched.legs[0]!.steps) {
    if (
      step.maneuver?.location?.length !== 2 ||
      !step.maneuver.location.every(Number.isFinite)
    )
      return rejected('A maneuver has no valid location.');
    const coordinate: Coordinate = [
      step.maneuver.location[1],
      step.maneuver.location[0],
    ];
    const projection = projectToLine(
      coordinate,
      chunk.source,
      previousProgress,
    );
    if (projection.distance > 35)
      return rejected('A maneuver is outside the matched source section.');
    previousProgress = Math.max(previousProgress, projection.progress);
    const length = cumulativeDistances(chunk.source).at(-1)!;
    candidates.push({
      progress: chunk.offset + projection.progress,
      coordinate,
      source: step,
      margin: Math.min(projection.progress, length - projection.progress),
    });
    // Walk the step geometry, not just the maneuver points. An access spur can
    // leave and rejoin the same junction at two different source positions.
    for (const [lng, lat] of step.geometry?.coordinates ?? []) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng))
        return rejected('A step geometry contains invalid coordinates.');
      const next = projectToLine([lat, lng], chunk.source, previousProgress);
      if (next.distance > 35)
        return rejected(
          'A step geometry cannot follow the saved trace in order.',
        );
      previousProgress = Math.max(previousProgress, next.progress);
    }
  }
  return {
    chunk,
    accepted: true,
    reason:
      'Coverage, snap distance, confidence and ordered shape checks passed.',
    confidence: matched.confidence,
    deviationMeters,
    candidates,
  };
}

export function maneuverInstruction(
  step: MatchStep,
  origin: string,
  destination: string,
): { instruction: string; note: string; review: boolean } {
  const { type, modifier, exit } = step.maneuver;
  const road = step.name?.trim() || step.ref?.trim();
  const on = road || 'the unnamed road shown on the map';
  let instruction: string;
  let note = road
    ? ''
    : 'Street name unavailable; confirm access-spur entry, any turnaround, and rejoining instructions with the organizer.';
  let review = !road && type !== 'arrive';
  const direction = modifier
    ?.replace('slight ', 'slightly ')
    .replace('sharp ', 'sharply ');
  if (type === 'depart') {
    instruction = `Start near ${origin} on ${on}.`;
    note =
      'Begin at the saved route departure point; confirm your exit from parking and initial travel direction.';
  } else if (type === 'arrive') {
    instruction = `Arrive at the saved endpoint for ${destination}.`;
    note = 'Confirm the authorized entrance and parking with the organizer.';
  } else if (modifier === 'uturn') {
    instruction = `Make a U-turn onto ${on}.`;
    note =
      'Confirm that this turnaround is legal, safe, and intended; organizer review is required.';
    review = true;
  } else if (
    ['turn', 'end of road'].includes(type) &&
    direction &&
    [
      'left',
      'right',
      'slightly left',
      'slightly right',
      'sharply left',
      'sharply right',
    ].includes(direction)
  ) {
    instruction = `Turn ${direction} onto ${on}.`;
  } else if (
    ['new name', 'continue', 'notification'].includes(type) ||
    (type === 'turn' && modifier === 'straight')
  ) {
    instruction = `Continue${modifier === 'straight' ? ' straight' : direction ? ` ${direction}` : ''} on ${on}.`;
    if (type === 'notification') {
      review = true;
      note = 'Routing notification: review this transition with the organizer.';
    }
  } else if (
    type === 'fork' &&
    ['left', 'right', 'slight left', 'slight right'].includes(modifier ?? '')
  ) {
    instruction = `Keep ${modifier!.includes('left') ? 'left' : 'right'} at the fork onto ${on}.`;
  } else if (type === 'merge') {
    instruction = `Merge${modifier === 'left' || modifier === 'right' ? ` ${modifier}` : ''} onto ${on}.`;
  } else if (type === 'on ramp' || type === 'off ramp') {
    instruction = `Take the${modifier?.includes('left') ? ' left' : modifier?.includes('right') ? ' right' : ''} ${type === 'on ramp' ? 'ramp' : 'exit'} onto ${on}.`;
  } else if (
    ['roundabout', 'rotary', 'roundabout turn'].includes(type) &&
    Number.isInteger(exit) &&
    exit! > 0
  ) {
    instruction = `At the roundabout, take exit ${exit} onto ${on}.`;
  } else if (['exit roundabout', 'exit rotary'].includes(type)) {
    instruction = `Exit the roundabout onto ${on}.`;
  } else {
    instruction = `REVIEW REQUIRED: ${road ? `maneuver near ${road}` : 'unnamed-road maneuver'}.`;
    note = `Unsupported routing maneuver (${type}${modifier ? ` / ${modifier}` : ''}); obtain manual instructions.`;
    review = true;
  }
  return { instruction, note, review };
}

export function mergeMatches(
  category: string,
  label: string,
  color: string,
  points: Coordinate[],
  checks: CheckedChunk[],
  origin: string,
  destination: string,
  configuredNotes: string[] = [],
): DraftRoute {
  const distance = cumulativeDistances(points).at(-1)!;
  const gaps = checks.filter((check) => !check.accepted);
  const warnings = [...configuredNotes];
  if (gaps.length)
    warnings.push(
      `${gaps.length} trace section(s) require manual instructions. Do not follow this as a complete route sheet.`,
    );
  const candidates = checks
    .filter((check) => check.accepted)
    .flatMap((check) => check.candidates)
    .filter((candidate) => {
      const type = candidate.source.maneuver.type;
      if (type === 'depart' && candidate.progress > 15) return false;
      if (type === 'arrive' && candidate.progress < distance - 15) return false;
      return !gaps.some(
        ({ chunk }) =>
          candidate.progress >= chunk.ownerStart &&
          candidate.progress < chunk.ownerEnd,
      );
    });
  candidates.sort((a, b) => a.progress - b.progress || b.margin - a.margin);
  const unique: Candidate[] = [];
  for (const candidate of candidates) {
    const duplicate = unique.find(
      (other) =>
        Math.abs(other.progress - candidate.progress) < 20 &&
        distanceMeters(other.coordinate, candidate.coordinate) < 15 &&
        other.source.maneuver.type === candidate.source.maneuver.type &&
        other.source.maneuver.modifier === candidate.source.maneuver.modifier &&
        other.source.name === candidate.source.name,
    );
    if (!duplicate) unique.push(candidate);
    else if (candidate.margin > duplicate.margin)
      Object.assign(duplicate, candidate);
  }
  const collapsed = unique.filter((candidate) => {
    const geometry = candidate.source.geometry?.coordinates;
    return (
      candidate.source.maneuver.type === 'turn' &&
      geometry &&
      geometry.length >= 2 &&
      cumulativeDistances(
        geometry.map(([lng, lat]) => [lat, lng] as Coordinate),
      ).at(-1)! < 1 &&
      unique.some(
        (other) =>
          other !== candidate &&
          Math.abs(other.progress - candidate.progress) < 5 &&
          distanceMeters(other.coordinate, candidate.coordinate) < 10,
      )
    );
  });
  const inCollapsedSpur = (candidate: Candidate) =>
    collapsed.some(
      (spur) =>
        Math.abs(spur.progress - candidate.progress) < 5 &&
        distanceMeters(spur.coordinate, candidate.coordinate) < 10,
    );
  let needsReview = gaps.length > 0 || collapsed.length > 0;
  if (collapsed.length)
    warnings.push(
      'A short access-spur or turnaround maneuver was collapsed by the matcher. Obtain manual instructions for the marked step before following this route.',
    );
  const steps: DraftStep[] = unique
    .filter((candidate) => !inCollapsedSpur(candidate))
    .map((candidate) => {
      const formatted = maneuverInstruction(
        candidate.source,
        origin,
        destination,
      );
      if (formatted.review) needsReview = true;
      return {
        instruction: formatted.instruction,
        note: formatted.note,
        coordinate: candidate.coordinate,
        progressMeters: Math.max(0, Math.min(distance, candidate.progress)),
        distanceMeters: 0,
        type: candidate.source.maneuver.type,
      };
    });
  for (const spur of collapsed)
    steps.push({
      instruction:
        'MANUAL INSTRUCTIONS REQUIRED: short access spur or turnaround.',
      note: 'The saved route visits an access spur and returns to this junction, but the matcher collapsed its movement. Confirm entry, any stop, a legal turnaround, and rejoining instructions with the organizer.',
      coordinate: null,
      progressMeters: spur.progress,
      distanceMeters: 0,
      type: 'gap',
    });
  for (const gap of gaps) {
    steps.push({
      instruction: `MANUAL INSTRUCTIONS REQUIRED — approx. ${(gap.chunk.ownerStart / 1609.344).toFixed(1)}–${(gap.chunk.ownerEnd / 1609.344).toFixed(1)} mi from the start.`,
      note: gap.reason,
      coordinate: null,
      progressMeters: gap.chunk.ownerStart,
      distanceMeters: 0,
      type: 'gap',
    });
  }
  steps.sort((a, b) => a.progressMeters - b.progressMeters);
  let previous = 0;
  for (const step of steps) {
    step.distanceMeters = Math.max(0, step.progressMeters - previous);
    previous = step.progressMeters;
  }
  if (!steps.length)
    throw new Error(
      `No direction or review steps were produced for ${category}.`,
    );
  return {
    category,
    label,
    color,
    status: needsReview ? 'needs-review' : 'draft',
    distanceMeters: distance,
    warnings,
    steps,
    checks: checks.map(
      ({ chunk, accepted, reason, confidence, deviationMeters }) => ({
        chunk: chunk.index,
        accepted,
        reason,
        confidence,
        deviationMeters,
      }),
    ),
  };
}
