// A thing thrown across the table: a coin, a stolen card. It leaves one point
// and arrives at another on a way that bends, as a thrown thing does.

import type { Stage } from "./stage.ts";

/** How far into the second half of its way a thing that fades late is still whole. */
const LATE = 0.7;

export interface Point {
  readonly x: number;
  readonly y: number;
}

interface Throw {
  readonly ms: number;
  readonly delay?: number;
  /**
   * It comes out of nothing or goes into nothing: the bank has no place on the
   * table. "late" goes only at the end of its way: it is seen whole until then.
   */
  readonly fades?: "in" | "out" | "late" | null;
  /** Its size on the way, against its size at rest: at the start, the middle and the end. */
  readonly sizes?: readonly [number, number, number];
  /** How far it turns on the way, in degrees. */
  readonly spin?: number;
}

/**
 * Puts `element` on the stage with its middle at `from` and throws it to `to`.
 * The element needs a width and a height of its own.
 */
export function thrown(
  element: HTMLElement,
  from: Point,
  to: Point,
  { ms, delay = 0, fades = null, sizes = [1, 1, 1], spin = 0 }: Throw,
  stage: Stage,
): void {
  Object.assign(element.style, {
    position: "absolute",
    left: `${String(from.x)}px`,
    top: `${String(from.y)}px`,
    willChange: "transform, opacity",
    // Unseen until its turn comes.
    opacity: "0",
  });
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const bend = Math.min(60, Math.hypot(dx, dy) / 4);
  const centred = "translate(-50%, -50%)";
  stage.show(
    element,
    [
      {
        transform: `${centred} scale(${String(sizes[0])})`,
        opacity: fades === "in" ? 0 : 1,
      },
      {
        transform: `${centred} translate(${String(dx / 2)}px, ${String(dy / 2 - bend)}px) scale(${String(sizes[1])}) rotate(${String(spin / 2)}deg)`,
        opacity: 1,
      },
      // The same way as without it: a point on the second half, where it is still whole.
      ...(fades === "late"
        ? [
            {
              transform: `${centred} translate(${String(dx * (0.5 + LATE / 2))}px, ${String(dy / 2 - bend + (dy / 2 + bend) * LATE)}px) scale(${String(sizes[1] + (sizes[2] - sizes[1]) * LATE)}) rotate(${String((spin / 2) * (1 + LATE))}deg)`,
              opacity: 1,
              offset: 0.5 + LATE / 2,
            },
          ]
        : []),
      {
        transform: `${centred} translate(${String(dx)}px, ${String(dy)}px) scale(${String(sizes[2])}) rotate(${String(spin)}deg)`,
        opacity: fades === "out" || fades === "late" ? 0 : 1,
      },
    ],
    { duration: ms, delay, easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
  );
}

/** The middle of a box. */
export const middle = (box: {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}): Point => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
