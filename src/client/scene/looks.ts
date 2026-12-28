// The looks of the moon scene (docs/working/visuals/plan.md, row 13). A look is
// numbers alone, so the shell can name one without loading the scene library.

export interface Look {
  /** How high the camera stands over the ground, in units of the scene (a crater is 4 to 18 wide). */
  readonly height: number;
  /** Where the horizon lies in the window, from 0 at its foot to 1 at its top. */
  readonly horizon: number;
  /** The radius of the Moon: a small one bends the horizon. */
  readonly radius: number;
  /** How far the ground reaches, as a factor on its 240 units. */
  readonly reach: number;
  /** Earth: degrees right of the middle, degrees over the horizon, and its radius in degrees. */
  readonly earth: { readonly right: number; readonly up: number; readonly size: number };
  /** The Sun: degrees right of the middle (behind the camera at 180) and over the horizon. */
  readonly sun: { readonly right: number; readonly up: number; readonly colour: number };
  /** The colour of the ground in full light, and the light that the shade keeps. */
  readonly ground: number;
  readonly shade: number;
}

export const LOOKS = {
  /** From the ground: the regolith runs to a near horizon, Earth stands over it. */
  horizon: {
    height: 3.2,
    horizon: 0.36,
    radius: 1500,
    reach: 1,
    earth: { right: 17, up: 13, size: 6.5 },
    sun: { right: -62, up: 13, colour: 0xf1f4ff },
    ground: 0x9aa1b4,
    shade: 0x1c2748,
  },
  /** From low orbit: the limb of the Moon bends across the window, Earth is small and far. */
  orbit: {
    height: 40,
    horizon: 0.42,
    radius: 2600,
    reach: 2.6,
    earth: { right: -19, up: 12, size: 3.2 },
    sun: { right: 118, up: 30, colour: 0xffffff },
    ground: 0xa6a9b3,
    shade: 0x141d3a,
  },
  /** From the ground at the end of a lunar day: a low warm Sun, long shade, a large Earth. */
  dusk: {
    height: 2.4,
    horizon: 0.42,
    radius: 1500,
    reach: 1,
    earth: { right: -21, up: 16, size: 6.5 },
    sun: { right: 74, up: 5, colour: 0xffd2a0 },
    ground: 0xb3a69c,
    shade: 0x2a1d44,
  },
} as const satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS;
