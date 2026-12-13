import { describe, expect, it } from 'vitest';

import { buildingHides, groundHides, stepsBetween, type Footprint } from './sight.ts';

describe('what hides what the camera view shows', () => {
  it('hides what is behind a ridge, not what is over level ground', () => {
    // From 100 m up to a point 2 km away, 100 m up too, over a ridge 160 m high halfway.
    expect(groundHides(100, 100, 2000, [90, 120, 160, 120, 90])).toBe(true);
    expect(groundHides(100, 100, 2000, [90, 95, 97, 95, 90])).toBe(false);
    expect(groundHides(100, 100, 2000, [null, null])).toBe(false);
  });

  it('reads the ground at even steps, more on a longer way', () => {
    expect(stepsBetween({ lat: 0, lon: 0 }, { lat: 0, lon: 0.001 }, 20)).toHaveLength(0);
    const steps = stepsBetween({ lat: 0, lon: 0 }, { lat: 0, lon: 0.01 }, 300);
    expect(steps).toHaveLength(10);
    expect(steps[0]?.lon).toBeCloseTo(0.01 / 11);
  });

  it('hides what is behind a building taller than the line of sight', () => {
    const block: Footprint = {
      ring: [
        { east: -20, north: 100 },
        { east: 20, north: 100 },
        { east: 20, north: 130 },
        { east: -20, north: 130 },
      ],
      height: 15,
    };
    expect(buildingHides({ east: 0, north: 300 }, 0, [block])).toBe(true);
    // To one side of it, or with a low one, in sight.
    expect(buildingHides({ east: 200, north: 300 }, 0, [block])).toBe(false);
    expect(buildingHides({ east: 0, north: 300 }, 0, [{ ...block, height: 1 }])).toBe(false);
    // The building this device is in hides nothing.
    const own: Footprint = {
      ...block,
      ring: [
        { east: -10, north: -10 },
        { east: 10, north: -10 },
        { east: 10, north: 10 },
        { east: -10, north: 10 },
      ],
    };
    expect(buildingHides({ east: 0, north: 300 }, 0, [own])).toBe(false);
  });
});
