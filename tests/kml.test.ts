import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseKML } from '../src/lib/kml';
import type { LegendItem } from '../src/lib/tours';
const legend: LegendItem[] = [
  {
    id: 'host-hotel',
    label: 'Host Hotel',
    iconType: 'star',
    color: '#a61c24',
    kmlStyles: ['style-host-hotel'],
  },
  {
    id: 'hotel',
    label: 'Hotels',
    iconType: 'bed',
    color: '#245c9a',
    kmlStyles: ['style-hotel'],
  },
  {
    id: 'registration',
    label: 'Registration',
    iconType: 'flag',
    color: '#28633d',
    kmlStyles: ['style-townhall'],
  },
];
const wrap = (body: string) =>
  `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${body}</Document></kml>`;

describe('supplied KML integration', () => {
  it('preserves the six v4 locations, categories, coordinates, addresses and callouts', () => {
    const data = parseKML(
      readFileSync('public/routes/galena-basecamp.kml', 'utf8'),
      legend,
    );
    expect(data.lines).toHaveLength(0);
    expect(data.waypoints).toHaveLength(6);
    expect(data.waypoints[0]).toMatchObject({
      name: 'DeSoto House Hotel — Host Hotel (230 S Main St)',
      address: '230 S Main St, Galena, IL 61036',
      category: 'host-hotel',
      coordinate: [42.41466, -90.4296417],
    });
    expect(data.waypoints[1]?.description).toContain(
      'Registration, Limited Trailer Parking',
    );
    expect(
      data.waypoints.filter((point) => point.category === 'hotel'),
    ).toHaveLength(2);
    expect(data.waypoints[3]?.name).toContain('Campground & RV');
  });
  for (const file of readdirSync('public/routes/source')) {
    it(`loads the original export ${file}`, () => {
      expect(
        parseKML(readFileSync(`public/routes/source/${file}`, 'utf8'), legend)
          .waypoints,
      ).toHaveLength(6);
    });
  }
  it('preserves all three scenic route sections and deduplicates renamed Potosi directions pins', () => {
    const data = parseKML(
      readFileSync('public/routes/galena-to-potosi.kml', 'utf8'),
      legend,
    );
    const original = parseKML(
      readFileSync('public/routes/imports/potosi-my-maps-original.kml', 'utf8'),
      legend,
    );
    expect(data.lines).toHaveLength(3);
    expect(data.lines.map((line) => line.coordinates)).toEqual(
      original.lines.map((line) => line.coordinates),
    );
    expect(data.lines.map((line) => line.category)).toEqual([
      'outbound',
      'outbound',
      'return',
    ]);
    expect(data.lines.map((line) => line.coordinates.length)).toEqual([
      802, 932, 978,
    ]);
    expect(data.waypoints).toHaveLength(22);
    expect(new Set(data.waypoints.map((point) => point.name)).size).toBe(22);
    expect(
      data.waypoints.filter((point) => point.category === 'club-sign'),
    ).toHaveLength(6);
    expect(
      data.waypoints.find((point) => point.name === 'LUNCH: Potosi Brewery')
        ?.coordinate,
    ).toEqual([42.676605, -90.7256174]);
    for (const point of data.waypoints)
      expect(
        original.waypoints.some(
          (source) =>
            source.name === point.name &&
            source.coordinate[0] === point.coordinate[0] &&
            source.coordinate[1] === point.coordinate[1],
        ),
      ).toBe(true);
    expect(
      data.waypoints.filter((point) => point.name === 'Banfield Bridge'),
    ).toHaveLength(1);
    expect(
      data.waypoints.find((point) => point.name === 'Rustic Road 99'),
    ).toMatchObject({ category: 'outbound' });
    expect(
      data.waypoints.filter((point) => point.category === 'stop'),
    ).toHaveLength(3);
  });
  it('explains how to resolve the supplied NetworkLink-only export', () => {
    expect(() =>
      parseKML(
        readFileSync('public/routes/imports/potosi-network-link.kml', 'utf8'),
        legend,
      ),
    ).toThrow('NetworkLink-only export');
  });
});

describe('KML robustness', () => {
  it('supports namespaced multigeometry, StyleMap and SchemaData', () => {
    const data = parseKML(
      `<k:kml xmlns:k="http://www.opengis.net/kml/2.2"><k:Document>
      <k:StyleMap id="mapped"><k:Pair><k:key>normal</k:key><k:styleUrl>#style-host-hotel</k:styleUrl></k:Pair></k:StyleMap>
      <k:Placemark><k:name>Test</k:name><k:styleUrl>#mapped</k:styleUrl>
      <k:MultiGeometry><k:Point><k:coordinates>-90,42</k:coordinates></k:Point>
      <k:LineString><k:coordinates>-90,42 -91,43</k:coordinates></k:LineString></k:MultiGeometry></k:Placemark>
      </k:Document></k:kml>`,
      legend,
    );
    expect(data.waypoints[0]?.category).toBe('host-hotel');
    expect(data.lines[0]?.coordinates).toEqual([
      [42, -90],
      [43, -91],
    ]);
    expect(
      parseKML(
        wrap(
          '<Placemark><ExtendedData><SchemaData><SimpleData name="category">hotel</SimpleData></SchemaData></ExtendedData><Point><coordinates>0,0</coordinates></Point></Placemark>',
        ),
        legend,
      ).waypoints[0]?.category,
    ).toBe('hotel');
  });
  it('uses safe text instead of executing imported HTML', () => {
    const data = parseKML(
      wrap(
        '<Placemark><name>&lt;img onerror="alert(1)"&gt;</name><description><![CDATA[<b>Hotel</b><br><script>alert(1)</script><img src=x onerror="alert(1)">Welcome]]></description><Point><coordinates>0,0</coordinates></Point></Placemark>',
      ),
      [],
    );
    expect(data.waypoints[0]?.description).toBe('Hotel\nWelcome');
    expect(data.waypoints[0]?.category).toBe('uncategorized');
    expect(data.waypoints[0]?.name).toContain('<img');
  });
  it.each([
    '<broken>',
    wrap(''),
    '<!DOCTYPE kml><kml/>',
    wrap(
      '<Placemark><Point><coordinates>200,42</coordinates></Point></Placemark>',
    ),
    wrap(
      '<Placemark><Point><coordinates>,42</coordinates></Point></Placemark>',
    ),
    wrap(
      '<Placemark><LineString><coordinates>-90,42</coordinates></LineString></Placemark>',
    ),
  ])('rejects invalid/unsupported input %s', (source) => {
    expect(() => parseKML(source, legend)).toThrow();
  });
});
