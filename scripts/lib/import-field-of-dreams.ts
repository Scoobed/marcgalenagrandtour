import { JSDOM } from 'jsdom';
import { readKML } from './tours.ts';
import { applyFieldRouteCorrections } from './field-route-corrections.ts';

export const fieldRouteIds = [
  'outbound-1',
  'outbound-2',
  'outbound-3',
  'inbound-1',
  'inbound-2',
  'inbound-3',
] as const;

export function importFieldOfDreams(source: string): string {
  readKML(source);
  const dom = new JSDOM('');
  try {
    const parser = new dom.window.DOMParser();
    const input = parser.parseFromString(source, 'application/xml');
    const ns = 'http://www.opengis.net/kml/2.2';
    const output = parser.parseFromString(
      `<kml xmlns="${ns}"><Document><name>Galena to Field of Dreams</name></Document></kml>`,
      'application/xml',
    );
    const document = output.getElementsByTagNameNS('*', 'Document')[0]!;
    const children = (node: Element, tag: string) =>
      Array.from(node.children).filter((child) => child.localName === tag);
    const name = (node: Element) =>
      children(node, 'name')[0]?.textContent?.trim() ?? '';
    const folders = Array.from(input.getElementsByTagNameNS('*', 'Folder'));
    const seenPoints = new Set<string>();
    const importedRoutes = new Set<string>();
    function append(original: Element, category: string) {
      const copy = output.importNode(original, true);
      children(copy, 'styleUrl').forEach((node) => node.remove());
      let extended = children(copy, 'ExtendedData')[0];
      if (!extended) {
        extended = output.createElementNS(ns, 'ExtendedData');
        copy.append(extended);
      }
      for (const field of Array.from(
        extended.querySelectorAll('[name="category"]'),
      ))
        field.remove();
      const field = output.createElementNS(ns, 'Data');
      field.setAttribute('name', 'category');
      const value = output.createElementNS(ns, 'value');
      value.textContent = category;
      field.append(value);
      extended.append(field);
      document.append(copy);
    }
    function appendPoint(point: Element, category: string) {
      const coordinates = point
        .getElementsByTagNameNS('*', 'Point')[0]
        ?.getElementsByTagNameNS('*', 'coordinates')[0]
        ?.textContent?.trim();
      if (!coordinates)
        throw new Error(`Missing point coordinates: ${name(point)}`);
      const key = JSON.stringify([
        name(point),
        coordinates.replace(/\s+/g, ' '),
      ]);
      if (!seenPoints.has(key)) {
        seenPoints.add(key);
        append(point, category);
      }
    }
    for (const [folderName, category] of [
      ['Locations', 'place'],
      ['Activities', 'activity'],
    ]) {
      const matches = folders.filter((folder) => name(folder) === folderName);
      if (matches.length !== 1)
        throw new Error(`Expected exactly one ${folderName} layer.`);
      for (const point of children(matches[0]!, 'Placemark'))
        appendPoint(point, category!);
    }
    for (const folder of folders) {
      const match = /^(Outbound|Inbound) - Option #([1-3])(?: -|$)/.exec(
        name(folder),
      );
      const lines = children(folder, 'Placemark').filter(
        (node) => node.getElementsByTagNameNS('*', 'LineString').length > 0,
      );
      if (!lines.length && !match) continue;
      if (
        !match ||
        lines.length !== 1 ||
        lines[0]!.getElementsByTagNameNS('*', 'LineString').length !== 1
      )
        throw new Error(`Review unexpected route layer: ${name(folder)}`);
      const id = `${match[1]!.toLowerCase()}-${match[2]}`;
      if (importedRoutes.has(id))
        throw new Error(`Duplicate route layer: ${id}`);
      importedRoutes.add(id);
      append(lines[0]!, id);
      for (const point of children(folder, 'Placemark').filter(
        (node) => node.getElementsByTagNameNS('*', 'Point').length > 0,
      ))
        appendPoint(point, 'route-waypoint');
    }
    if (fieldRouteIds.some((id) => !importedRoutes.has(id)))
      throw new Error(
        'Expected all three outbound and three inbound route layers.',
      );
    const normalized = `<?xml version="1.0" encoding="UTF-8"?>\n${new dom.window.XMLSerializer().serializeToString(output)}\n`;
    const original = readKML(source);
    const imported = readKML(normalized);
    if (
      JSON.stringify(original.lines.map((line) => line.coordinates)) !==
      JSON.stringify(imported.lines.map((line) => line.coordinates))
    )
      throw new Error(
        'Imported route geometry differs from the original export.',
      );
    return applyFieldRouteCorrections(normalized, source);
  } finally {
    dom.window.close();
  }
}
