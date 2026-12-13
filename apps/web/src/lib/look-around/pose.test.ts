import { describe, expect, it } from 'vitest';

import { cameraPose, easedPose, turnDegrees } from './pose.ts';

const upright = { beta: 90, gamma: 0, absolute: true } as const;

describe("the back camera's pose", () => {
  it('points where an upright phone faces, level, from the absolute orientation', () => {
    const north = cameraPose({ ...upright, alpha: 0 });
    expect(north?.heading).toBeCloseTo(0);
    expect(north?.pitch).toBeCloseTo(0);
    // Alpha turns anticlockwise: facing east, it reads 270.
    const east = cameraPose({ ...upright, alpha: 270 });
    expect(east?.heading).toBeCloseTo(90);
    expect(east?.pitch).toBeCloseTo(0);
  });

  it('looks up or down as the phone leans back or forward', () => {
    expect(cameraPose({ alpha: 0, beta: 120, gamma: 0, absolute: true })?.pitch).toBeCloseTo(30);
    expect(cameraPose({ alpha: 0, beta: 60, gamma: 0, absolute: true })?.pitch).toBeCloseTo(-30);
  });

  it("takes an iPhone's compass heading, whose alpha is not tied to north", () => {
    const pose = cameraPose({
      alpha: 123,
      beta: 90,
      gamma: 0,
      absolute: false,
      webkitCompassHeading: 200,
    });
    expect(pose?.heading).toBe(200);
    expect(pose?.pitch).toBeCloseTo(0);
  });

  it('has no heading without the compass, nor straight down', () => {
    expect(cameraPose({ alpha: 10, beta: 90, gamma: 0, absolute: false })).toBeNull();
    expect(cameraPose({ alpha: 10, beta: 0, gamma: 0, absolute: true })).toBeNull();
    expect(cameraPose({ alpha: null, beta: null, gamma: null, absolute: true })).toBeNull();
  });

  it('eases towards a new reading the short way round north', () => {
    expect(turnDegrees(350, 10)).toBe(20);
    expect(turnDegrees(10, 350)).toBe(-20);
    const eased = easedPose({ heading: 350, pitch: 0 }, { heading: 10, pitch: 10 }, 0.5);
    expect(eased.heading).toBeCloseTo(0);
    expect(eased.pitch).toBeCloseTo(5);
  });
});
