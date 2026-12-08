import type { Coordinate, LegendItem } from './tours';

export interface Waypoint {
  name: string;
  address: string;
  description: string;
  category: string;
  coordinate: Coordinate;
}
export interface RouteData {
  lines: { coordinates: Coordinate[]; category: string; name: string }[];
  waypoints: Waypoint[];
}

function descendants(element: Document | Element, name: string): Element[] {
  return Array.from(element.getElementsByTagNameNS('*', name));
}
function text(element: Element, name: string): string {
  return descendants(element, name)[0]?.textContent?.trim() ?? '';
}
function coordinates(value: string): Coordinate[] {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tuple) => {
      const parts = tuple.split(',');
      if (parts.length < 2 || !parts[0]?.trim() || !parts[1]?.trim()) {
        throw new Error('KML contains an incomplete coordinate.');
      }
      const lng = Number(parts[0]);
      const lat = Number(parts[1]);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
      ) {
        throw new Error('KML contains an invalid coordinate.');
      }
      return [lat, lng];
    });
}

function plainDescription(value: string): string {
  // Parse in an inert document, drop active elements, then use textContent in popups.
  const document = new DOMParser().parseFromString(value, 'text/html');
  document
    .querySelectorAll('script, style, iframe, object')
    .forEach((node) => node.remove());
  document.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
  return document.body.textContent?.trim().slice(0, 3000) ?? '';
}

export function parseKML(source: string, legend: LegendItem[]): RouteData {
  if (/<!DOCTYPE|<!ENTITY/i.test(source))
    throw new Error('KML document types and entities are not supported.');
  const document = new DOMParser().parseFromString(source, 'application/xml');
  if (
    descendants(document, 'parsererror').length ||
    document.documentElement.localName !== 'kml'
  ) {
    throw new Error('The route file is not valid KML XML.');
  }
  const result: RouteData = { lines: [], waypoints: [] };
  const styleMaps = new Map<string, string>();
  for (const styleMap of descendants(document, 'StyleMap')) {
    const pair = descendants(styleMap, 'Pair').find(
      (item) => text(item, 'key') === 'normal',
    );
    if (pair) styleMaps.set(`#${styleMap.id}`, text(pair, 'styleUrl'));
  }
  for (const placemark of descendants(document, 'Placemark')) {
    const data = new Map<string, string>();
    for (const field of descendants(placemark, 'Data')) {
      data.set(field.getAttribute('name') ?? '', text(field, 'value'));
    }
    for (const field of descendants(placemark, 'SimpleData')) {
      data.set(
        field.getAttribute('name') ?? '',
        field.textContent?.trim() ?? '',
      );
    }
    const styleURL = text(placemark, 'styleUrl');
    const style = (styleMaps.get(styleURL) ?? styleURL).replace(/^#/, '');
    const category =
      data.get('category') ??
      legend.find((item) => item.kmlStyles.includes(style))?.id ??
      'uncategorized';
    for (const line of descendants(placemark, 'LineString')) {
      const points = coordinates(text(line, 'coordinates'));
      if (points.length < 2)
        throw new Error('A route line needs at least two coordinates.');
      result.lines.push({
        coordinates: points,
        category,
        name: text(placemark, 'name'),
      });
    }
    for (const point of descendants(placemark, 'Point')) {
      const coordinate = coordinates(text(point, 'coordinates'))[0];
      if (!coordinate) throw new Error('A waypoint is missing its coordinate.');
      result.waypoints.push({
        name:
          data.get('Callout') || text(placemark, 'name') || 'Unnamed location',
        address: text(placemark, 'address'),
        description: plainDescription(text(placemark, 'description')),
        category,
        coordinate,
      });
    }
  }
  if (!result.lines.length && !result.waypoints.length) {
    if (descendants(document, 'NetworkLink').length) {
      throw new Error(
        'This is a NetworkLink-only export. Download the linked full KML and save it locally; remote links are not followed automatically.',
      );
    }
    throw new Error('No supported LineString or Point geometry was found.');
  }
  return result;
}
