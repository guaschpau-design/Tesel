import { describe, expect, it } from 'vitest';

import { kilovolts, landmarksOf } from './build-landmarks.ts';

const LINE = [
  { lat: 39.4, lon: -0.4 },
  { lat: 39.41, lon: -0.39 },
  { lat: 39.42, lon: -0.38 },
];

describe('landmarks from OpenStreetMap', () => {
  it('reads a line’s highest voltage in kilovolts', () => {
    expect(kilovolts('400000;220000')).toBe(400);
    expect(kilovolts('132000')).toBe(132);
    expect(kilovolts('high')).toBeNull();
    expect(kilovolts(undefined)).toBeNull();
  });

  it('gives a power line and its towers, at its points', () => {
    const found = landmarksOf({
      type: 'way',
      id: 1,
      geometry: LINE,
      tags: { power: 'line', voltage: '220000' },
    });
    expect(found.map(([layer]) => layer)).toEqual(['power', 'tower']);
    expect(found[0]?.[1].properties).toEqual({ voltage: 220 });
    expect(found[1]?.[1].geometry).toEqual({
      type: 'MultiPoint',
      coordinates: [
        [-0.4, 39.4],
        [-0.39, 39.41],
        [-0.38, 39.42],
      ],
    });
  });

  it('gives a mast at its point, a peak with its height and nothing without one', () => {
    expect(
      landmarksOf({
        type: 'node',
        id: 2,
        lat: 39,
        lon: 0,
        tags: { man_made: 'mast', height: '45 m' },
      }),
    ).toEqual([
      [
        'mast',
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [0, 39] },
          properties: { height: 45 },
        },
      ],
    ]);
    const [peak] = landmarksOf({
      type: 'node',
      id: 3,
      lat: 38.8,
      lon: 0.1,
      tags: { natural: 'peak', name: 'Montgó', ele: '753.2' },
    });
    expect(peak?.[1].properties).toEqual({ name: 'Montgó', ele: 753 });
    expect(
      landmarksOf({ type: 'node', id: 4, lat: 1, lon: 1, tags: { natural: 'peak', ele: '?' } }),
    ).toEqual([]);
  });

  it('gives a river or stream that runs dry as its line', () => {
    const dry = landmarksOf({
      type: 'way',
      id: 8,
      geometry: LINE,
      tags: { waterway: 'stream', intermittent: 'yes', name: 'Barranc de Xiva' },
    });
    expect(dry).toEqual([
      [
        'dry',
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: LINE.map(({ lat, lon }) => [lon, lat]) },
          properties: { name: 'Barranc de Xiva' },
        },
      ],
    ]);
  });

  it('gives a care home as its area where it is drawn as one, else as a point', () => {
    const area = landmarksOf({
      type: 'way',
      id: 5,
      geometry: [...LINE, LINE[0] ?? { lat: 0, lon: 0 }],
      tags: { amenity: 'nursing_home', name: 'Residencia Sol' },
    });
    expect(area[0]?.[1].geometry.type).toBe('Polygon');
    const point = landmarksOf({
      type: 'node',
      id: 6,
      lat: 39,
      lon: 0,
      tags: { social_facility: 'nursing_home' },
    });
    expect(point[0]?.[1].geometry.type).toBe('Point');
    expect(
      landmarksOf({ type: 'node', id: 7, lat: 0, lon: 0, tags: { amenity: 'bench' } }),
    ).toEqual([]);
  });
});
