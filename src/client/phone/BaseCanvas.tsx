// One Base on the phone's stage (architecture, Phone table): fitted whole,
// never larger than cells of 104 px. A sideways drag at the fitted size turns
// to the next player, two fingers zoom up to three times, one finger pans
// while zoomed, and a tap on a card opens the reader. Nothing here sends: it
// changes the interface state only. A card that answers your decision glows.
// While a Module is placed the Base is fitted around its places (`Places.tsx`).

import { useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { layoutOf, type Placement } from "../table/layout.ts";
import {
  IDLE,
  clampCamera,
  follow,
  pointerCancel,
  pointerDown,
  pointerMove,
  pointerUp,
  type Effect,
  type Point,
} from "./gestures.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import {
  leastZoom,
  Places,
  targetOf,
  usePlacesCamera,
  type Offer,
  type Target,
} from "./Places.tsx";
import { FIT, type Camera } from "./ui.ts";
import styles from "./phone.module.css";

type Base = GameView["players"][number]["base"];

/** The largest cell: one card width. */
const MOST_CELL = 104;
const PAD = 8;

interface BaseCanvasProps {
  readonly base: Base;
  readonly camera: Camera;
  readonly onCamera: (camera: Camera) => void;
  readonly onTurn: (by: 1 | -1) => void;
  /** A card was tapped, or pressed from the keyboard. */
  readonly onRead: (instance: string) => void;
  /** Whether a player lies before and after this one: a swipe that way can turn. */
  readonly ends: { readonly before: boolean; readonly after: boolean };
  /** The cards that answer your decision. */
  readonly glow?: ReadonlySet<string>;
  /** The places of the Module being placed, and the Module on the place chosen. */
  readonly offer?: Offer;
  /** The least zoom of the places now drawn, 1 without any. */
  readonly onLeast?: (least: number) => void;
}

const NO_GLOW: ReadonlySet<string> = new Set();

interface Size {
  readonly width: number;
  readonly height: number;
}

/** The cards of a Base as placements: the Station lies at the origin, upright. */
function cardsOf(
  base: Base,
): (Placement & { readonly instance: string; readonly cardId: string })[] {
  const { station } = base;
  return [
    { instance: station.instance, cardId: station.cardId, x: 0, y: 0, q: 0 },
    ...base.modules,
  ];
}

export function BaseCanvas({
  base,
  camera,
  onCamera,
  onTurn,
  onRead,
  ends,
  glow = NO_GLOW,
  offer,
  onLeast,
}: BaseCanvasProps) {
  const element = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 });
  const [slide, setSlide] = useState(0);
  const gesture = useRef(IDLE);
  // The camera of the latest move, before React draws it: moves come faster than renders.
  const latest = useRef(camera);
  // While fingers are down the fit stays as it was when they came down (concept, rule 7).
  // It is state, so that releasing it draws the Base at the fit worked out again.
  const [frozen, setFrozen] = useState<number | null>(null);
  // What lies under the first finger, which a tap opens or chooses.
  const pressed = useRef<Target | null>(null);
  const toFit = useRef(onCamera);
  toFit.current = onCamera;

  useLayoutEffect(() => {
    const canvas = element.current;
    if (canvas === null) return;
    let last: Size | null = null;
    const measure = () => {
      const size = { width: canvas.clientWidth, height: canvas.clientHeight };
      // A new size, as on rotation or when the browser's bars come and go, fits the Base again.
      if (last !== null && (last.width !== size.width || last.height !== size.height)) {
        toFit.current(FIT);
      }
      last = size;
      setRoom(size);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
    };
  }, []);

  const cards = cardsOf(base);
  // While a Module is placed the fit takes in every place it may go to.
  const unit = [...cards, ...(offer?.extent ?? [])].map((placed) => layoutOf(placed, 1));
  const left = Math.min(...unit.map((box) => box.x));
  const top = Math.min(...unit.map((box) => box.y));
  const columns = Math.max(...unit.map((box) => box.x + box.width)) - left;
  const rows = Math.max(...unit.map((box) => box.y + box.height)) - top;
  const fitted = Math.max(
    1,
    Math.floor(
      Math.min(MOST_CELL, (room.width - PAD * 2) / columns, (room.height - PAD * 2) / rows),
    ),
  );
  const fit = frozen ?? fitted;
  const least = leastZoom(offer, fit);
  const drawn = camera.scale < least ? { ...camera, scale: least } : camera;
  latest.current = gesture.current === IDLE ? drawn : latest.current;
  const cell = fit * drawn.scale;
  const tellLeast = useRef(onLeast);
  tellLeast.current = onLeast;
  useLayoutEffect(() => {
    tellLeast.current?.(least);
  }, [least]);

  usePlacesCamera(offer, { left, top, columns, rows, fit, room, pad: PAD }, drawn, least, onCamera);

  const point = (event: ReactPointerEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - box.left - box.width / 2,
      y: event.clientY - box.top - box.height / 2,
    };
  };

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
        const size = { width: columns * fit, height: rows * fit };
        const next = clampCamera(
          follow(latest.current, effect.before, effect.after),
          size,
          room,
          least,
        );
        latest.current = next;
        onCamera(next);
        return;
      }
      case "end":
        setFrozen(null);
        if (latest.current.scale < 1.05) onCamera(FIT);
        return;
      case "tap":
        press(pressed.current);
        return;
      case "none":
        return;
    }
  };

  /** A tap or a key on a card, a place or the preview: it opens or chooses, and never sends. */
  const press = (target: Target | null) => {
    switch (target?.kind) {
      case "card":
        onRead(target.instance);
        return;
      case "cell":
        offer?.onCell(target.x, target.y);
        return;
      case "preview":
        offer?.onPreview();
        return;
      case undefined:
        return;
    }
  };
  // Fingers and the mouse press by the tap above; a click without a pointer is the keyboard.
  const byKey = (target: Target) => (event: ReactMouseEvent) => {
    if (event.detail === 0) press(target);
  };

  const settled = () => {
    if (gesture.current === IDLE) setFrozen(null);
  };

  return (
    <div
      ref={element}
      className={styles.canvas}
      data-testid="phone-stage"
      data-scale={Math.round(drawn.scale * 100) / 100}
      data-pan={`${String(Math.round(camera.x))},${String(Math.round(camera.y))}`}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        if (gesture.current === IDLE || event.isPrimary) setFrozen(fitted);
        if (event.isPrimary) pressed.current = targetOf(event.target as Element);
        const zoomed = latest.current.scale > 1;
        const [next, effect] = pointerDown(
          gesture.current,
          event.pointerId,
          point(event),
          event.timeStamp,
          zoomed,
          event.isPrimary,
        );
        gesture.current = next;
        apply(effect);
      }}
      onPointerMove={(event) => {
        const [next, effect] = pointerMove(gesture.current, event.pointerId, point(event));
        gesture.current = next;
        apply(effect);
      }}
      onPointerUp={(event) => {
        const [next, effect] = pointerUp(
          gesture.current,
          event.pointerId,
          point(event),
          event.timeStamp,
        );
        gesture.current = next;
        apply(effect);
        settled();
      }}
      onPointerCancel={(event) => {
        const [next, effect] = pointerCancel(gesture.current, event.pointerId);
        gesture.current = next;
        apply(effect);
        settled();
      }}
      // A capture lost without a lift ends that finger as a cancel; after a lift it does nothing.
      onLostPointerCapture={(event) => {
        const [next, effect] = pointerCancel(gesture.current, event.pointerId);
        gesture.current = next;
        apply(effect);
        settled();
      }}
    >
      {room.width > 0 && (
        <div
          className={styles.base}
          style={{
            width: columns * cell,
            height: rows * cell,
            left: `calc(50% + ${String(drawn.x + slide)}px)`,
            top: `calc(50% + ${String(drawn.y)}px)`,
          }}
        >
          {cards.map((card) => {
            const box = layoutOf(card, cell);
            return (
              <button
                key={card.instance}
                type="button"
                className={styles.placed}
                data-instance={card.instance}
                data-pick={glow.has(card.instance) ? "" : undefined}
                aria-label={`${cardName(card.cardId)}${glow.has(card.instance) ? ", answers your decision" : ""}`}
                aria-haspopup="dialog"
                style={{
                  left: box.x - left * cell,
                  top: box.y - top * cell,
                  width: box.width,
                  height: box.height,
                }}
                onClick={byKey({ kind: "card", instance: card.instance })}
              >
                <span className={styles.centred}>
                  <PhoneCard cardId={card.cardId} width={cell} turns={card.q} />
                </span>
              </button>
            );
          })}
          {offer !== undefined && (
            <Places offer={offer} origin={{ x: left, y: top }} cell={cell} press={byKey} />
          )}
        </div>
      )}
    </div>
  );
}
