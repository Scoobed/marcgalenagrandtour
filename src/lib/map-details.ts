export interface PrintInset {
  id: string;
  title: string;
  position: 'top-right' | 'bottom-left';
  categories: string[];
  labelLocations: boolean;
}

export interface PrintCallout {
  category: string;
  number: number;
  label: string;
  detail: string;
  overviewPosition: [number, number];
  detailPosition: [number, number];
}

export interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function boxesOverlap(a: MapBox, b: MapBox, gap = 4): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

export function placeCallout(
  preferred: [number, number],
  size: { width: number; height: number },
  frame: { width: number; height: number },
  blocked: MapBox[],
): MapBox {
  const margin = 8;
  const maxX = frame.width - size.width - margin;
  const maxY = frame.height - size.height - margin;
  if (maxX < margin || maxY < margin)
    throw new Error(
      'Callout text does not fit its map. Shorten the label or enlarge the detail.',
    );
  const requested = {
    x: preferred[0] * frame.width,
    y: preferred[1] * frame.height,
  };
  const make = (x: number, y: number): MapBox => ({
    ...size,
    x: Math.max(margin, Math.min(maxX, x)),
    y: Math.max(margin, Math.min(maxY, y)),
  });
  const first = make(requested.x, requested.y);
  if (!blocked.some((box) => boxesOverlap(first, box))) return first;
  const candidates: MapBox[] = [];
  for (let y = margin; y <= maxY; y += 16) {
    for (let x = margin; x <= maxX; x += 20) {
      const box = make(x, y);
      if (!blocked.some((other) => boxesOverlap(box, other)))
        candidates.push(box);
    }
  }
  candidates.sort(
    (a, b) =>
      Math.hypot(a.x - requested.x, a.y - requested.y) -
      Math.hypot(b.x - requested.x, b.y - requested.y),
  );
  if (!candidates[0])
    throw new Error(
      'Callouts overlap the detail maps or other labels. Adjust the map-sheet label positions.',
    );
  return candidates[0];
}

export function mapDetailsValid(
  insets: PrintInset[],
  callouts: PrintCallout[],
  categories: string[],
): boolean {
  return (
    new Set(insets.map((inset) => inset.id)).size === insets.length &&
    new Set(insets.map((inset) => inset.position)).size === insets.length &&
    new Set(callouts.map((callout) => callout.category)).size ===
      callouts.length &&
    new Set(callouts.map((callout) => callout.number)).size ===
      callouts.length &&
    insets.every((inset) =>
      inset.categories.every((category) => categories.includes(category)),
    ) &&
    callouts.every((callout) => categories.includes(callout.category))
  );
}
