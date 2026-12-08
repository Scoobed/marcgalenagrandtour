import { readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

function authoredFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? authoredFiles(path)
      : ['.ts', '.mjs', '.astro', '.css', '.md', '.py'].includes(extname(path))
        ? [path]
        : [];
  });
}

describe('American English conventions', () => {
  it('declares the US English page and social-sharing locale', () => {
    const layout = readFileSync('src/layouts/Layout.astro', 'utf8');
    expect(layout).toContain('<html lang="en-US">');
    expect(layout).toContain('<meta property="og:locale" content="en_US" />');
  });

  it('keeps authored site text and documentation free of common British spellings', () => {
    // Original KMLs and generated maps are intentionally not rewritten.
    // Add narrow file/phrase exceptions here if an official proper name requires one.
    const british =
      /\b(?:programmes?|metres?|kilometres?|centimetres?|millimetres?|colour(?:s|ed|ing|less)?|centres?|grey|behaviours?|favours?|honours?|organis(?:e|es|ed|er|ers|ing|ation|ations)|travell(?:ed|ing|er|ers)|cancelled|catalogues?|licences?|neighbours?|theatres?|tyres?|petrol|whilst|towards|initialis(?:e|es|ed|ing)|recognis(?:e|es|ed|ing)|analys(?:e|ed|ing))\b/gi;
    const violations = [
      ...authoredFiles('src'),
      ...authoredFiles('scripts'),
      'README.md',
    ].flatMap((path) => {
      const matches = readFileSync(path, 'utf8').match(british);
      return matches ? [`${path}: ${[...new Set(matches)].join(', ')}`] : [];
    });
    expect(violations).toEqual([]);
  });
});
