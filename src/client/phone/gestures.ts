// What fingers do on the stage (architecture, Phone table, Gestures), as pure
// functions of pointer events. Points are pixels from the stage's centre. A
// tap, a swipe and a pinch only change the interface; nothing here sends.

import type { Camera } from "./ui.ts";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A pointer that moves less than this is still pressing. */
const TAP_PX = 10;
/** A press that lasts longer is no tap. */
const TAP_MS = 500;
/** A sideways drag at the fitted size turns to the next player after this. */
const TURN_PX = 60;
/** The camera may push the Base this far past the stage's edge. */
const MARGIN_PX = 24;
const MOST_SCALE = 3;

interface Finger {
  readonly start: Point;
  readonly now: Point;
}

export interface GestureState {
  /** `press`: one finger, not yet moved; `spent`: fingers are down and do nothing more. */
  readonly mode: "idle" | "press" | "swipe" | "pan" | "pinch" | "spent";
  readonly fingers: ReadonlyMap<number, Finger>;
  readonly downAt: number;
  readonly zoomed: boolean;
}

export type Effect =
  | { readonly kind: "none" }
  | { readonly kind: "tap"; readonly at: Point }
  /** A swipe in progress: the Base follows the finger sideways. */
  | { readonly kind: "slide"; readonly dx: number }
  | { readonly kind: "turn"; readonly by: 1 | -1 }
  /** A swipe that turned nothing: the Base returns. */
  | { readonly kind: "settle" }
  /** The camera follows the fingers from `before` to `after`. */
  | { readonly kind: "move"; readonly before: readonly Point[]; readonly after: readonly Point[] }
  /** The fingers lifted after a pan, a pinch or a drag that did nothing. */
  | { readonly kind: "end" };

export const IDLE: GestureState = { mode: "idle", fingers: new Map(), downAt: 0, zoomed: false };

const NONE: Effect = { kind: "none" };

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * A finger comes down. `primary` marks the first finger of a touch: any finger
 * still held then is one whose lift the browser lost, and it is forgotten.
 */
export function pointerDown(
  state: GestureState,
  id: number,
  at: Point,
  time: number,
  zoomed: boolean,
  primary = false,
): [GestureState, Effect] {
  if (primary && state.fingers.size > 0) {
    const [fresh] = pointerDown(IDLE, id, at, time, zoomed);
    return [fresh, { kind: "settle" }];
  }
  if (state.fingers.size >= 2) return [state, NONE];
  const fingers = new Map(state.fingers).set(id, { start: at, now: at });
  if (fingers.size === 1) return [{ mode: "press", fingers, downAt: time, zoomed }, NONE];
  const wasSwipe = state.mode === "swipe";
  return [
    { ...state, mode: "pinch", fingers },
    wasSwipe || state.mode === "press" ? { kind: "settle" } : NONE,
  ];
}

export function pointerMove(state: GestureState, id: number, at: Point): [GestureState, Effect] {
  const finger = state.fingers.get(id);
  if (finger === undefined) return [state, NONE];
  const before = [...state.fingers.values()].map(({ now }) => now);
  const fingers = new Map(state.fingers).set(id, { ...finger, now: at });
  const after = [...fingers.values()].map(({ now }) => now);
  let mode = state.mode;
  if (mode === "press" && distance(finger.start, at) >= TAP_PX) {
    const dx = Math.abs(at.x - finger.start.x);
    const dy = Math.abs(at.y - finger.start.y);
    mode = state.zoomed ? "pan" : dx > dy ? "swipe" : "spent";
  }
  const next = { ...state, mode, fingers };
  switch (mode) {
    case "swipe":
      return [next, { kind: "slide", dx: at.x - finger.start.x }];
    case "pan":
    case "pinch":
      return [next, { kind: "move", before, after }];
    case "idle":
    case "press":
    case "spent":
      return [next, NONE];
  }
}

export function pointerUp(
  state: GestureState,
  id: number,
  at: Point,
  time: number,
): [GestureState, Effect] {
  const finger = state.fingers.get(id);
  if (finger === undefined) return [state, NONE];
  const fingers = new Map(state.fingers);
  fingers.delete(id);
  if (fingers.size > 0) return [{ ...state, mode: "spent", fingers }, NONE];
  switch (state.mode) {
    case "press":
      return [
        IDLE,
        time - state.downAt < TAP_MS && distance(finger.start, at) < TAP_PX
          ? { kind: "tap", at: finger.start }
          : NONE,
      ];
    case "swipe": {
      const dx = at.x - finger.start.x;
      return [
        IDLE,
        Math.abs(dx) >= TURN_PX ? { kind: "turn", by: dx < 0 ? 1 : -1 } : { kind: "settle" },
      ];
    }
    case "idle":
    case "pan":
    case "pinch":
    case "spent":
      return [IDLE, { kind: "end" }];
  }
}

/** The browser took the pointer: no tap and no turn, and a swipe returns. */
export function pointerCancel(state: GestureState, id: number): [GestureState, Effect] {
  if (!state.fingers.has(id)) return [state, NONE];
  const fingers = new Map(state.fingers);
  fingers.delete(id);
  if (fingers.size > 0) return [{ ...state, mode: "spent", fingers }, NONE];
  return [
    IDLE,
    state.mode === "swipe" || state.mode === "press" ? { kind: "settle" } : { kind: "end" },
  ];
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
 * between them stays between them.
 */
export function follow(camera: Camera, before: readonly Point[], after: readonly Point[]): Camera {
  const from = grip(before);
  const to = grip(after);
  const scale = before.length > 1 ? (camera.scale * to.spread) / from.spread : camera.scale;
  const grown = scale / camera.scale;
  return {
    scale,
    x: to.x - (from.x - camera.x) * grown,
    y: to.y - (from.y - camera.y) * grown,
  };
}

/**
 * The offset that brings the stretch `from`..`to` into view with the least move, in a stage that
 * reaches `half` either side of its centre. The stretch lies as it does with no offset.
 */
export function reveal(offset: number, from: number, to: number, half: number): number {
  if (from + offset < -half) return -half - from;
  return to + offset > half ? half - to : offset;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Keeps the scale between `least`, the fit unless places are offered, and three times the fit,
 * and the Base on the stage.
 */
export function clampCamera(camera: Camera, fitted: Size, room: Size, least = 1): Camera {
  const scale = Math.min(Math.max(MOST_SCALE, least), Math.max(least, camera.scale));
  const limit = (base: number, space: number) =>
    Math.max(0, (base * scale - space) / 2) + MARGIN_PX;
  const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));
  return {
    scale,
    x: clamp(camera.x, limit(fitted.width, room.width)),
    y: clamp(camera.y, limit(fitted.height, room.height)),
  };
}
