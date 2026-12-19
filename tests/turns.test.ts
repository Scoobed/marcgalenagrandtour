import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import matter from 'gray-matter';
import {
  extractTurns,
  readTurnMapManifest,
  turnFingerprint,
  TURN_MAP_VERSION,
} from '../src/lib/turns';
import { frameKey, renderTurnSVG, turnFrame } from '../scripts/lib/turn-svg';
import { scaffoldTour } from '../scripts/lib/scaffold-tour';

const body = matter(
  readFileSync('src/content/tours/galena-to-potosi.md', 'utf8'),
).content;
const kml = readFileSync('public/routes/galena-to-potosi.kml', 'utf8');
const steps = extractTurns(body);
const roots: string[] = [];
const temporary = () => {
  const root = mkdtempSync(resolve(tmpdir(), 'galena-turn-test-'));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe('single-source turn extraction', () => {
  it('keeps all 20 directions in order without inventing missing maneuver coordinates', () => {
    expect(steps).toHaveLength(20);
    expect(steps.filter((step) => step.coordinate)).toHaveLength(17);
    expect(steps[0]).toMatchObject({
      id: 'step-01',
      legNumber: 1,
      category: 'outbound',
      coordinate: [42.453356, -90.457252],
    });
    expect(steps[13]).toMatchObject({ legNumber: 1, category: 'return' });
    expect(steps[15]).toMatchObject({
      coordinate: null,
      title: 'US-61 South · 7.9 mi → Stay straight onto CR-HH',
    });
    expect(steps[3]?.note).toContain('CLUB SIGN! Just past Hyview');
    expect(steps[7]).toMatchObject({
      coordinate: null,
      title: 'US-61 N / Main St → Left on Indian Creek Rd',
    });
    expect(steps[8]).toMatchObject({
      coordinate: null,
      title: 'Indian Creek Rd · 3.8 mi → Veer right onto Banfield Rd',
    });
    expect(steps[9]?.note).toContain(
      'Veer left onto Long Branch Rd past Marsha Lane',
    );
    expect(steps[14]?.note).toContain('Word handout: right; KML note: left');
    expect(steps[16]?.title).toContain('3.2 mi');
    expect(steps[19]?.title).toContain('Arrive back in Galena');
  });
  it('supports per-turn framing overrides and escaped source text', () => {
    const turns = extractTurns(
      '<ol class="turn-list"><li><button data-turn data-lat="42" data-lng="-90" data-map-radius="400"><strong>A &amp; B</strong><span>Keep &lt;left&gt;.</span></button></li></ol>',
    );
    expect(turns[0]).toMatchObject({
      title: 'A & B',
      note: 'Keep <left>.',
      radius: 400,
    });
  });
  it.each(['', 'NaN', '91'])('rejects bad latitude %s', (lat) => {
    expect(() =>
      extractTurns(
        `<ol class="turn-list"><li><button data-turn data-lat="${lat}" data-lng="-90">Turn</button></li></ol>`,
      ),
    ).toThrow('invalid coordinates');
  });
  it('rejects invalid framing rather than requesting a huge region', () => {
    expect(() =>
      extractTurns(
        '<ol class="turn-list"><li><div class="turn-step" data-map-radius="10000">Turn</div></li></ol>',
      ),
    ).toThrow('75–1500');
  });
});

describe('saved turn map integrity', () => {
  it('validates all shipped maps without a network request', () => {
    expect(
      readTurnMapManifest('galena-to-potosi', steps, kml).steps,
    ).toHaveLength(20);
  });
  it('detects changed notes, coordinates, category, framing and KML', () => {
    for (const change of [
      { note: 'Updated' },
      { coordinate: [43, -91] as [number, number] },
      { radius: 500 },
      { category: 'other' },
    ]) {
      const edited = [{ ...steps[0]!, ...change }, ...steps.slice(1)];
      expect(() =>
        readTurnMapManifest('galena-to-potosi', edited, kml),
      ).toThrow('Stale or missing');
    }
    expect(() =>
      readTurnMapManifest('galena-to-potosi', steps, `${kml}\n`),
    ).toThrow('Stale or missing');
  });
  it('rejects absent images and unsafe tour paths', () => {
    const root = temporary();
    mkdirSync(resolve(root, 'public/turn-maps/demo'), { recursive: true });
    const step = steps[0]!;
    writeFileSync(
      resolve(root, 'public/turn-maps/demo/manifest.json'),
      JSON.stringify({
        version: TURN_MAP_VERSION,
        steps: [
          {
            id: step.id,
            fingerprint: turnFingerprint(step, kml),
            image: `/turn-maps/demo/${step.id}.svg`,
          },
        ],
      }),
    );
    expect(() => readTurnMapManifest('demo', [step], kml, root)).toThrow(
      'missing map',
    );
    expect(() => readTurnMapManifest('../escape', [], '')).toThrow('lowercase');
  });
  it('frames and renders an attributed north-up SVG without executing road names', () => {
    const step = steps[0]!;
    const frame = turnFrame(step);
    expect(frameKey(frame).split(',')).toHaveLength(4);
    expect(frame[0]).toBeLessThan(step.coordinate![0]);
    const svg = renderTurnSVG(
      step,
      [
        {
          type: 'way',
          id: 1,
          tags: { highway: 'primary', name: '<script>bad</script>' },
          geometry: [
            { lat: frame[0] + 0.001, lon: frame[1] + 0.001 },
            { lat: frame[2] - 0.001, lon: frame[3] - 0.001 },
          ],
        },
      ],
      { lines: [], waypoints: [] },
    );
    expect(svg).toContain('OpenStreetMap contributors');
    expect(svg).toContain('>N</text>');
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('https://tile.');
  });
});

describe('safe KML tour scaffolding', () => {
  it('creates a draft guide and preserves KML without fabricating maneuvers', () => {
    const root = temporary();
    const input = resolve(root, 'source with spaces.kml');
    writeFileSync(input, kml);
    const result = scaffoldTour({
      root,
      kml: input,
      slug: 'river-loop',
      title: 'River: "Loop"',
    });
    const parsed = matter(readFileSync(result.markdownPath, 'utf8'));
    expect(parsed.data.title).toBe('River: "Loop"');
    expect(parsed.data.turnMapAppendix).toBe(false);
    expect(parsed.data.kind).toBe('driving');
    expect(parsed.content).toContain('No driving maneuvers have been inferred');
    expect(readFileSync(result.kmlPath, 'utf8')).toBe(kml);
    expect(() =>
      scaffoldTour({ root, kml: input, slug: 'river-loop' }),
    ).toThrow('overwrite');
  });
  it('allows an already-dropped local KML and detects locations-only guides', () => {
    const root = temporary();
    mkdirSync(resolve(root, 'public/routes'), { recursive: true });
    const input = resolve(root, 'public/routes/arrival.kml');
    writeFileSync(input, readFileSync('public/routes/galena-basecamp.kml'));
    const result = scaffoldTour({ root, kml: input, slug: 'arrival' });
    expect(matter(readFileSync(result.markdownPath, 'utf8')).data.kind).toBe(
      'basecamp',
    );
  });
  it('rejects NetworkLinks and traversal without modifying the project', () => {
    const root = temporary();
    const input = resolve(root, 'wrapper.kml');
    writeFileSync(
      input,
      readFileSync('public/routes/imports/potosi-network-link.kml'),
    );
    expect(() => scaffoldTour({ root, kml: input, slug: 'new-tour' })).toThrow(
      'NetworkLink-only',
    );
    expect(() => scaffoldTour({ root, kml: input, slug: '../escape' })).toThrow(
      'SLUG',
    );
  });
});
