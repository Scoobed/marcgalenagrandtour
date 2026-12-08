import { describe, expect, it } from 'vitest';
import { navigationLinks, withBase } from '../src/lib/tours';
import turnSteps from '../src/plugins/turn-steps.mjs';
describe('navigation and deployment paths', () => {
  it('prefixes project Pages paths exactly once', () => {
    expect(withBase('/routes/galena-basecamp.kml', '/grand-tour/')).toBe(
      '/grand-tour/routes/galena-basecamp.kml',
    );
    expect(withBase('/tours/galena/', '/')).toBe('/tours/galena/');
    expect(withBase('/', '/grand-tour')).toBe('/grand-tour/');
  });
  it('encodes Google waypoints and uses endpoints only for Apple', () => {
    const links = navigationLinks({
      origin: [42, -90],
      destination: [43, -91],
      waypoints: [[42.5, -90.5]],
    });
    const google = new URL(links.google);
    expect(google.searchParams.get('api')).toBe('1');
    expect(google.searchParams.get('waypoints')).toBe('42.5,-90.5');
    expect(new URL(links.apple).searchParams.get('daddr')).toBe('43,-91');
  });
});
describe('Markdown turn validation', () => {
  const node = (lat: string) => ({
    type: 'element',
    tagName: 'button',
    properties: { dataTurn: '', dataLat: lat, dataLng: '-90' },
    children: [{ type: 'text', value: 'Turn left' }],
  });
  const file = {
    fail(message: string): never {
      throw new Error(message);
    },
  };
  it('adds button type and styling to ordinary HTML turns', () => {
    const turn = node('42');
    turnSteps()({ type: 'root', children: [turn] }, file);
    expect(turn.properties).toMatchObject({
      type: 'button',
      className: ['turn-step'],
    });
  });
  it('rejects invalid coordinates at build time', () => {
    expect(() =>
      turnSteps()({ type: 'root', children: [node('100')] }, file),
    ).toThrow('valid coordinates');
  });
});
