// The look of the scene as numbers, which the shell holds without loading three.js.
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

/** The look the operator chose from three: a low warm Sun, a large waning Earth at the left. */
export const DUSK: Look = {
  seed: 52,
  craterOffset: -115,
  horizon: 0.44,
  radius: 145,
  span: 6.2,
  slope: 0.077,
  light: 0xffc595,
  shade: 0x282044,
  earth: { x: 0.26, y: 0.748, size: 0.149, phase: -0.24 },
};
