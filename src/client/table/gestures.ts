// What fingers and a mouse do to the Base (architecture, Behaviour), as pure
// functions. Every point is in pixels from the centre of the Base's viewport.

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** How the Base is drawn: its scale, and where its centre lies. */
export interface Camera {
  readonly scale: number;
  readonly pan: Point;
}

/** A press that moves less is a tap. */
const DRAG_PX = 8;

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function isDrag(from: Point, to: Point): boolean {
  return distance(from, to) >= DRAG_PX;
}

export function clampScale(scale: number): number {
  return Math.max(0.15, Math.min(3, scale));
}

/** The middle of the first two fingers, and how far apart they are. */
function grip([first, second = first]: readonly Point[]): Point & { readonly spread: number } {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    spread: Math.max(1, distance(first, second)),
  };
}

/**
 * The camera after the fingers moved: one pans, two also zoom, and what lay
 * between them stays between them. Both lists hold the same fingers in the
 * same order, and at least one.
 */
export function follow(
  { scale, pan }: Camera,
  before: readonly Point[],
  after: readonly Point[],
): Camera {
  const from = grip(before);
  const to = grip(after);
  const next = before.length > 1 ? clampScale((scale * to.spread) / from.spread) : scale;
  const grown = next / scale;
  return {
    scale: next,
    pan: { x: to.x - (from.x - pan.x) * grown, y: to.y - (from.y - pan.y) * grown },
  };
}
