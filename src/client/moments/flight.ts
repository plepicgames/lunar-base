// How a card moves through the air, for both tables. There is one motion: the
// plain look is the straight slide the table always had, and the fancy look
// (`switches.ts`) is the same motion with a longer way over the table.

import { fancyOn } from "./switches.ts";

export const MOTION_MS = 250;
export const FANCY_MS = 460;

export interface Look {
  readonly ms: number;
  readonly easing: string;
  /** How far the card rises over the table at the middle of its way, in pixels. */
  readonly lift: number;
  /** How much larger it is there: 1 is its own size. */
  readonly grow: number;
  /** How far it leans there, in degrees. */
  readonly lean: number;
}

const PLAIN: Look = { ms: MOTION_MS, easing: "ease-out", lift: 0, grow: 1, lean: 0 };
const FANCY: Look = {
  ms: FANCY_MS,
  easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  lift: 36,
  grow: 1.14,
  lean: 5,
};

/** The look of a motion that starts now. */
export const lookNow = (): Look => (fancyOn() ? FANCY : PLAIN);

/** What the card looks like `t` of its way along, over where a straight slide would have it. */
export function inTheAir(look: Look, t: number): string {
  const up = Math.sin(Math.PI * t);
  return `translateY(${String(-look.lift * up)}px) scale(${String(1 + (look.grow - 1) * up)}) rotate(${String(look.lean * up)}deg)`;
}
