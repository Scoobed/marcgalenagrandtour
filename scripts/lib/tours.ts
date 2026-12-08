import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import matter from 'gray-matter';
import { JSDOM } from 'jsdom';
import { parseKML } from '../../src/lib/kml.ts';
import type { LegendItem } from '../../src/lib/tours.ts';
import {
  directionsMarkup,
  readSavedDirections,
} from '../../src/lib/directions.ts';

export function loadTours(
  root = process.cwd(),
  includeGeneratedDirections = true,
) {
  const directory = resolve(root, 'src/content/tours');
  return readdirSync(directory)
    .filter((file) => file.endsWith('.md'))
    .sort()
    .map((file) => {
      const parsed = matter(readFileSync(resolve(directory, file), 'utf8'));
      const id = file.slice(0, -3);
      if (!/^\/routes\/[a-zA-Z0-9/_-]+\.kml$/.test(parsed.data.kmlFile ?? '')) {
        throw new Error(`Invalid local KML path for ${id}.`);
      }
      const kml = readFileSync(
        resolve(root, `public${parsed.data.kmlFile}`),
        'utf8',
      );
      const generated =
        includeGeneratedDirections && parsed.data.generatedDirections
          ? directionsMarkup(
              readSavedDirections(
                id,
                kml,
                parsed.data.legendItems,
                parsed.data.directionNotes ?? {},
                root,
              ),
            )
          : '';
      return {
        id,
        body: parsed.content + generated,
        authoredBody: parsed.content,
        data: parsed.data,
        kml,
      };
    });
}
export function readKML(source: string, legend: LegendItem[] = []) {
  const dom = new JSDOM('');
  const previous = globalThis.DOMParser;
  globalThis.DOMParser = dom.window.DOMParser;
  try {
    return parseKML(
      source,
      legend.map((item) => ({ ...item, kmlStyles: item.kmlStyles ?? [] })),
    );
  } finally {
    globalThis.DOMParser = previous;
    dom.window.close();
  }
}
