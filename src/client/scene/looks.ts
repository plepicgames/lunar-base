// The shell can select a view without loading three.js.
export interface Look {
  readonly seed: number;
  /** Distance to shift the near craters in texels. */
  readonly craterOffset: number;
  /** Height of the skyline as a fraction of the window. */
  readonly horizon: number;
  /** Lunar radius and width of one terrain patch in camera heights. */
  readonly radius: number;
  readonly span: number;
  /** Signed slope of the sunlight. Negative puts the Sun on the left. */
  readonly slope: number;
  readonly light: number;
  readonly shade: number;
  /** Centre in window fractions, radius in window heights and phase toward the viewer. */
  readonly earth: {
    readonly x: number;
    readonly y: number;
    readonly size: number;
    readonly phase: number;
  };
}

export const LOOKS = {
  horizon: {
    seed: 17,
    craterOffset: 0,
    horizon: 0.39,
    radius: 105,
    span: 8,
    slope: -0.24,
    light: 0xc3d3ee,
    shade: 0x172446,
    earth: { x: 0.73, y: 0.735, size: 0.126, phase: 0.34 },
  },
  orbit: {
    seed: 71,
    craterOffset: 26,
    horizon: 0.52,
    radius: 5,
    span: 2.55,
    slope: 0.49,
    light: 0xdcdde5,
    shade: 0x192644,
    earth: { x: 0.28, y: 0.74, size: 0.071, phase: 0.82 },
  },
  dusk: {
    seed: 52,
    craterOffset: -115,
    horizon: 0.44,
    radius: 145,
    span: 6.2,
    slope: 0.077,
    light: 0xffc595,
    shade: 0x282044,
    earth: { x: 0.26, y: 0.748, size: 0.149, phase: -0.24 },
  },
} as const satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS;
