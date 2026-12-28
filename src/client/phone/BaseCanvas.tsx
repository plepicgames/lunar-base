// One Base on the phone's stage (architecture, Phone table): fitted whole,
// never larger than cells of 104 px. A sideways drag at the fitted size turns
// to the next player, two fingers zoom up to three times, one finger pans
// while zoomed, and a tap on a card opens the reader. Nothing here sends: it
// changes the interface state only. A card that answers your decision glows.
// While a Module is placed the Base is fitted around its places (`Places.tsx`).

import { useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { layoutOf, type Placement } from "../table/layout.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import { leastZoom, Places, usePlacesCamera, type Offer, type Target } from "./Places.tsx";
import { useStagePointers } from "./stage-pointers.ts";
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
  /** The least zoom of the places now drawn, 1 without any, and whether all are in view. */
  readonly onPlaces?: (least: number, all: boolean) => void;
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
  onPlaces,
}: BaseCanvasProps) {
  const element = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 });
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

  const pointers = useStagePointers({ ends, onTurn, onCamera, onTap: press });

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
  const fit = pointers.frozen ?? fitted;
  const least = leastZoom(offer, fit);
  const drawn = camera.scale < least ? { ...camera, scale: least } : camera;
  pointers.draws({
    camera: drawn,
    fitted,
    base: { width: columns * fit, height: rows * fit },
    room,
    least,
  });
  const cell = fit * drawn.scale;
  usePlacesCamera(offer, { left, top, columns, rows, fit, room, pad: PAD }, drawn, least, onCamera);

  /** Where the Base's top left corner lies on the stage as it is drawn now. */
  const corner = {
    x: room.width / 2 + drawn.x + pointers.slide - (columns * cell) / 2,
    y: room.height / 2 + drawn.y - (rows * cell) / 2,
  };
  /** Whether any of a card at `box` of the Base lies on the stage. */
  const inView = (box: Size & { readonly x: number; readonly y: number }) => {
    const [x, y] = [corner.x + box.x, corner.y + box.y];
    return x < room.width && y < room.height && x + box.width > 0 && y + box.height > 0;
  };
  /** Whether each place lies wholly on the stage. */
  const all = (offer?.cells ?? []).every((place) => {
    const x = corner.x + (place.x - left) * cell;
    const y = corner.y + (place.y - top) * cell;
    return x > -1 && y > -1 && x + cell < room.width + 1 && y + cell < room.height + 1;
  });
  const tellPlaces = useRef(onPlaces);
  tellPlaces.current = onPlaces;
  useLayoutEffect(() => {
    tellPlaces.current?.(least, all);
  }, [least, all]);

  return (
    <div
      ref={element}
      className={styles.canvas}
      data-testid="phone-stage"
      data-scale={Math.round(drawn.scale * 100) / 100}
      data-pan={`${String(Math.round(camera.x))},${String(Math.round(camera.y))}`}
      {...pointers.handlers}
    >
      {room.width > 0 && (
        <div
          className={styles.base}
          style={{
            width: columns * cell,
            height: rows * cell,
            left: `calc(50% + ${String(drawn.x + pointers.slide)}px)`,
            top: `calc(50% + ${String(drawn.y)}px)`,
          }}
        >
          {cards.map((card) => {
            const box = layoutOf(card, cell);
            const at = { x: box.x - left * cell, y: box.y - top * cell };
            return (
              <button
                key={card.instance}
                type="button"
                className={styles.placed}
                data-instance={card.instance}
                data-card={card.instance}
                data-pick={glow.has(card.instance) ? "" : undefined}
                aria-label={`${cardName(card.cardId)}${glow.has(card.instance) ? ", answers your decision" : ""}`}
                aria-haspopup="dialog"
                style={{
                  left: at.x,
                  top: at.y,
                  width: box.width,
                  height: box.height,
                }}
                onClick={byKey({ kind: "card", instance: card.instance })}
              >
                <span className={styles.centred}>
                  <PhoneCard
                    cardId={card.cardId}
                    width={cell}
                    turns={card.q}
                    away={!inView({ ...box, ...at })}
                  />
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
