// The fingers on the stage (architecture, Phone table, Gestures): it feeds the
// pointer events to `gestures.ts` and applies what they mean. While fingers are
// down the fit stays as it was when they came down (concept, rule 7), so a new
// view never moves the Base under them. A tap hands over what lay under the
// first finger; nothing here sends.

import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  IDLE,
  clampCamera,
  follow,
  pointerCancel,
  pointerDown,
  pointerMove,
  pointerUp,
  type Effect,
  type GestureState,
  type Point,
} from "./gestures.ts";
import { targetOf, type Target } from "./Places.tsx";
import { FIT, type Camera } from "./ui.ts";

interface Size {
  readonly width: number;
  readonly height: number;
}

interface Does {
  readonly ends: { readonly before: boolean; readonly after: boolean };
  readonly onTurn: (by: 1 | -1) => void;
  readonly onCamera: (camera: Camera) => void;
  readonly onTap: (target: Target | null) => void;
}

/** What the stage draws now, which the next move starts from. */
interface Drawn {
  readonly camera: Camera;
  /** The cell the fit gives now, held while fingers are down. */
  readonly fitted: number;
  /** The Base at the fit, and the stage it lies on. */
  readonly base: Size;
  readonly room: Size;
  readonly least: number;
}

const NOTHING: Size = { width: 0, height: 0 };

export function useStagePointers({ ends, onTurn, onCamera, onTap }: Does) {
  const [slide, setSlide] = useState(0);
  // It is state, so that releasing it draws the Base at the fit worked out again.
  const [frozen, setFrozen] = useState<number | null>(null);
  const gesture = useRef(IDLE);
  const drawn = useRef<Drawn>({ camera: FIT, fitted: 1, base: NOTHING, room: NOTHING, least: 1 });
  // The camera of the latest move, before React draws it: moves come faster than renders.
  const latest = useRef(FIT);
  // What lies under the first finger, which a tap opens or chooses.
  const pressed = useRef<Target | null>(null);

  const apply = (effect: Effect) => {
    switch (effect.kind) {
      case "slide": {
        const open = effect.dx < 0 ? ends.after : ends.before;
        setSlide(effect.dx * (open ? 0.6 : 0.2));
        return;
      }
      case "turn":
        setSlide(0);
        if (effect.by === 1 ? ends.after : ends.before) onTurn(effect.by);
        return;
      case "settle":
        setSlide(0);
        return;
      case "move": {
        const { base, room, least } = drawn.current;
        const moved = follow(latest.current, effect.before, effect.after);
        latest.current = clampCamera(moved, base, room, least);
        onCamera(latest.current);
        return;
      }
      case "end":
        setFrozen(null);
        if (latest.current.scale < 1.05) onCamera(FIT);
        return;
      case "tap":
        onTap(pressed.current);
        return;
      case "none":
        return;
    }
  };

  const take = ([next, effect]: [GestureState, Effect]) => {
    gesture.current = next;
    apply(effect);
  };
  /** After a finger went: with none left the fit is worked out again. */
  const lift = (result: [GestureState, Effect]) => {
    take(result);
    if (gesture.current === IDLE) setFrozen(null);
  };
  const cancel = (event: ReactPointerEvent) => {
    lift(pointerCancel(gesture.current, event.pointerId));
  };

  return {
    /** The cell held while fingers are down, or null. */
    frozen,
    /** How far a sideways drag has moved the Base, in pixels. */
    slide,
    /** Called with each render: what is drawn. */
    draws: (now: Drawn) => {
      drawn.current = now;
      if (gesture.current === IDLE) latest.current = now.camera;
    },
    handlers: {
      onPointerDown: (event: ReactPointerEvent) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        if (gesture.current === IDLE || event.isPrimary) setFrozen(drawn.current.fitted);
        if (event.isPrimary) pressed.current = targetOf(event.target as Element);
        const zoomed = latest.current.scale > 1;
        const { pointerId: id, timeStamp, isPrimary } = event;
        take(pointerDown(gesture.current, id, point(event), timeStamp, zoomed, isPrimary));
      },
      onPointerMove: (event: ReactPointerEvent) => {
        take(pointerMove(gesture.current, event.pointerId, point(event)));
      },
      onPointerUp: (event: ReactPointerEvent) => {
        lift(pointerUp(gesture.current, event.pointerId, point(event), event.timeStamp));
      },
      onPointerCancel: cancel,
      // A capture lost without a lift ends that finger as a cancel; after a lift it does nothing.
      onLostPointerCapture: cancel,
    },
  };
}

/** Where a pointer is, in pixels from the stage's centre. */
function point(event: ReactPointerEvent): Point {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    x: event.clientX - box.left - box.width / 2,
    y: event.clientY - box.top - box.height / 2,
  };
}
