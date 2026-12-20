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

const LEAST_SCALE = 0.15;

export function clampScale(scale: number, least = LEAST_SCALE): number {
  return Math.max(least, Math.min(3, scale));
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
 * same order, and at least one. A pinch stops at the scale `least`.
 */
export function follow(
  { scale, pan }: Camera,
  before: readonly Point[],
  after: readonly Point[],
  least?: number,
): Camera {
  const from = grip(before);
  const to = grip(after);
  const next = before.length > 1 ? clampScale((scale * to.spread) / from.spread, least) : scale;
  const grown = next / scale;
  return {
    scale: next,
    pan: { x: to.x - (from.x - pan.x) * grown, y: to.y - (from.y - pan.y) * grown },
  };
}

interface Edges {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How far to move a box so that it lies inside the room, its left and top edge first. */
export function shiftInto(box: Edges, room: Edges): Point {
  const along = (start: number, end: number, from: number, to: number) =>
    start < from ? from - start : Math.max(from - start, Math.min(0, to - end));
  return {
    x: along(box.left, box.right, room.left, room.right),
    y: along(box.top, box.bottom, room.top, room.bottom),
  };
}
