import { offsetMeters } from '@tesel/core';
import { describe, expect, it } from 'vitest';

import { focalPixels, sight, type Screen } from './projection.ts';

const SCREEN: Screen = { width: 400, height: 800, videoWidth: 720, videoHeight: 1280 };
const HERE = { lat: 39.47, lon: -0.38 };
const eye = (heading: number, pitch = 0) => ({ at: HERE, height: 100, pose: { heading, pitch } });

describe('where things show on the picture', () => {
  it('works out the focal length from the picture as it covers the screen', () => {
    // The picture is fitted to the screen's height: 1280 px of video are 800 of screen.
    expect(focalPixels(SCREEN)).toBeCloseTo(400 / Math.tan((32.5 * Math.PI) / 180));
  });

  it('puts what is straight ahead, at eye level, in the middle', () => {
    const ahead = offsetMeters(HERE, 500, 0);
    const seen = sight(eye(0), ahead, 100, SCREEN);
    expect(seen.metres).toBeCloseTo(500, 0);
    expect(seen.x).toBeCloseTo(200);
    expect(seen.y).toBeCloseTo(400, 0);
    expect(seen.inView).toBe(true);
  });

  it('puts what is to the right to the right, and what is higher, higher', () => {
    const right = sight(eye(350), offsetMeters(HERE, 500, 0), 150, SCREEN);
    expect(right.turn).toBeCloseTo(10);
    expect(right.x ?? 0).toBeGreaterThan(200);
    expect(right.y ?? 0).toBeLessThan(400);
  });

  it('moves things down the picture as the camera looks up', () => {
    const level = sight(eye(0), offsetMeters(HERE, 500, 0), 100, SCREEN);
    const up = sight(eye(0, 10), offsetMeters(HERE, 500, 0), 100, SCREEN);
    expect(up.y ?? 0).toBeGreaterThan(level.y ?? 0);
  });

  it('leaves out what is behind or beside the camera, saying which way to turn', () => {
    const behind = sight(eye(0), offsetMeters(HERE, -500, 0), 100, SCREEN);
    expect(behind.inView).toBe(false);
    expect(behind.x).toBeNull();
    const left = sight(eye(0), offsetMeters(HERE, 100, -300), 100, SCREEN);
    expect(left.inView).toBe(false);
    expect(left.turn).toBeLessThan(0);
  });
});
