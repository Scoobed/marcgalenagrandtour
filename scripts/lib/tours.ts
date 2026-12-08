import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import matter from 'gray-matter';
import { JSDOM } from 'jsdom';
import { parseKML } from '../../src/lib/kml.ts';
import type { LegendItem } from '../../src/lib/tours.ts';

export function loadTours(root = process.cwd()) {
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
      return {
        id,
        body: parsed.content,
        data: parsed.data,
        kml: readFileSync(
          resolve(root, `public${parsed.data.kmlFile}`),
          'utf8',
        ),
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
