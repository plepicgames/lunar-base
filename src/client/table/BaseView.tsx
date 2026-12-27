import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { Card } from "../cards/Card.tsx";
import { Tag } from "../cards/Tag.tsx";
import { nameShowing } from "../words/names.ts";
import { layoutOf, type Placement } from "./layout.ts";
import { useCardReader } from "./Log.tsx";
import { BASE_CARD_WIDTH } from "./sizing.ts";
import styles from "./BaseView.module.css";

type Base = GameView["players"][number]["base"];
const CELL = 90;
/** The least room between the cards and the edge of the area: a marked card has a ring. */
const PAD = 8;
/** Up to three cards are never fitted wider than this, and each further card may be 14 px wider. */
const FEW = { cards: 3, more: 14 } as const;
/** A Base drawn larger than this does not enlarge its tags further. */
const TAG_LIMIT = BASE_CARD_WIDTH / CELL;
/** How much a tag may grow against a Base drawn small: the widest then still fits its card. */
const TAG_GROWTH = 1.9;

/** A press on a marked card that moves less than this is a click, in CSS pixels. */
const CLICK_PX = 5;

/** What a pending decision offers on this Base: cells to pick and a card not yet in it. */
/** What the preview of a Build shows, drawn by the style sheet over the card. */
const PLACING = "Placing";

export interface Offer {
  /** One outline per cell; each is a button with this name. */
  readonly cells: readonly { readonly x: number; readonly y: number; readonly label: string }[];
  /** The card as it would lie; a press on it is `onPreview`. */
  readonly preview: (Placement & { readonly cardId: string; readonly label: string }) | null;
  /** Every placement the offer can show: the Base is fitted around all of them. */
  readonly extent: readonly Placement[];
  readonly onCell: (x: number, y: number) => void;
  readonly onPreview: () => void;
}

interface BaseViewProps {
  readonly base: Base;
  readonly small?: boolean;
  /** The widest a card may be drawn to fit the Base: only one of many cards gets there. */
  readonly widest?: number;
  /** The page scrolls: the wheel over the Base scrolls it and does not enlarge the cards. */
  readonly scrolls?: boolean;
  /** Instances of cards to mark: a pending decision points at them. */
  readonly highlighted?: ReadonlySet<string>;
  /**
   * The bar holds the answers of the marked cards: a click on one goes there. The cards are no
   * buttons, for a drag of the Base may begin on them, and Tab and a screen reader have the bar.
   */
  readonly onAsk?: (instance: string) => void;
  readonly offer?: Offer;
  readonly targets?: ReadonlyMap<string, { label: string; onPress: () => void }>;
  /** Whose Base this is: it lies in one row with the buttons, so that they cover no card. */
  readonly heading?: ReactNode;
  /** Names the button that shows the side of the Station that is down, when the view carries it. */
  readonly lookLabel?: string;
}

/** A press on a control of the stage is a press, not the start of a drag of the Base. */
function keepFromDrag(event: PointerEvent): void {
  event.stopPropagation();
}

export function BaseView({
  base,
  small = false,
  widest = BASE_CARD_WIDTH,
  scrolls = false,
  highlighted,
  onAsk,
  offer,
  targets,
  heading,
  lookLabel,
}: BaseViewProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ x: number; y: number } | null>(null);
  /** The marked card that is pressed, until the press becomes a drag of the Base. */
  const pressed = useRef<string | null>(null);
  const [size, setSize] = useState({ width: small ? 130 : 600, height: small ? 80 : 360 });
  const [zoom, setZoom] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const { read, close, reader } = useCardReader();
  // Another Base, or a changed one, starts fitted. The controls stay, and the focus on them.
  const shape = JSON.stringify(base);
  const [drawn, setDrawn] = useState(shape);
  if (drawn !== shape) {
    setDrawn(shape);
    setZoom(null);
    setPan({ x: 0, y: 0 });
    close();
  }
  // The named side lies under the Outpost; the view carries it only for those who may know it.
  const { station } = base;
  const other = station.side === "terran_outpost" ? station.named : null;
  const cards = useMemo(
    () => [
      { instance: base.station.instance, cardId: base.station.cardId, x: 0, y: 0, q: 0 as const },
      ...base.modules,
    ],
    [base],
  );
  const boxes = cards.map((card) => layoutOf(card, CELL));
  // The stage holds the cards and whatever the offer can draw beside them.
  const reach = [...boxes, ...(offer?.extent ?? []).map((placement) => layoutOf(placement, CELL))];
  const left = Math.min(...reach.map((box) => box.x));
  const top = Math.min(...reach.map((box) => box.y));
  const width = Math.max(...reach.map((box) => box.x + box.width)) - left;
  const height = Math.max(...reach.map((box) => box.y + box.height)) - top;
  const preview = offer?.preview ?? null;
  const previewBox = preview === null ? null : layoutOf(preview, CELL);
  const padding = small ? 3 : PAD;
  // A Base of a card or two would look absurdly big in a large window.
  const most = Math.min(widest, BASE_CARD_WIDTH + FEW.more * Math.max(0, cards.length - FEW.cards));
  const fit = Math.min(
    most / CELL,
    (size.width - padding * 2) / width,
    (size.height - padding * 2) / height,
  );
  const scale = zoom ?? fit;
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth && element.clientHeight) {
        setSize({ width: element.clientWidth, height: element.clientHeight });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => {
        window.removeEventListener("resize", measure);
      };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a drag ends with the Base it began on
  useLayoutEffect(() => {
    dragging.current = null;
  }, [shape]);

  const changeZoom = (factor: number) => {
    setZoom(Math.max(0.15, Math.min(3, scale * factor)));
  };
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || small || scrolls) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) =>
        Math.max(0.15, Math.min(3, (current ?? fit) * (event.deltaY < 0 ? 1.1 : 1 / 1.1))),
      );
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
    };
  }, [fit, small, scrolls]);
  return (
    <div className={`${styles.view} ${small ? styles.small : ""}`}>
      {!small && (
        <div className={styles.head}>
          {heading}
          <div className={styles.controls}>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => {
                changeZoom(1.25);
              }}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => {
                changeZoom(0.8);
              }}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Fit Base"
              onClick={() => {
                setZoom(null);
                setPan({ x: 0, y: 0 });
              }}
            >
              Fit
            </button>
            {lookLabel !== undefined && other !== null && (
              <button type="button" aria-label={lookLabel} onClick={read(other)}>
                Other side
              </button>
            )}
          </div>
        </div>
      )}
      <div
        ref={viewport}
        className={styles.viewport}
        data-testid="base-viewport"
        data-scale={scale}
        data-fitted={zoom === null && pan.x === 0 && pan.y === 0}
        tabIndex={small ? undefined : 0}
        aria-label={small ? "Base preview" : "Base grid; drag or use arrow keys to pan"}
        onPointerDown={
          small
            ? undefined
            : (event) => {
                pressed.current = null;
                const target = event.target as Element;
                if (target.closest("button")) return;
                if (onAsk !== undefined && event.button === 0) {
                  const marked = target.closest<HTMLElement>("[data-highlighted]");
                  pressed.current = marked?.dataset["card"] ?? null;
                }
                dragging.current = { x: event.clientX, y: event.clientY };
                event.currentTarget.setPointerCapture(event.pointerId);
              }
        }
        onPointerMove={
          small
            ? undefined
            : (event) => {
                if (!dragging.current) return;
                const delta = {
                  x: event.clientX - dragging.current.x,
                  y: event.clientY - dragging.current.y,
                };
                if (pressed.current !== null && Math.hypot(delta.x, delta.y) < CLICK_PX) return;
                pressed.current = null;
                dragging.current = { x: event.clientX, y: event.clientY };
                setPan((current) => ({ x: current.x + delta.x, y: current.y + delta.y }));
              }
        }
        onPointerUp={
          small
            ? undefined
            : () => {
                dragging.current = null;
              }
        }
        onPointerCancel={
          small
            ? undefined
            : () => {
                dragging.current = null;
                pressed.current = null;
              }
        }
        // After a tap the browser moves the focus here, and only then comes the click.
        onClick={() => {
          if (pressed.current !== null) onAsk?.(pressed.current);
          pressed.current = null;
        }}
        onKeyDown={
          small
            ? undefined
            : (event) => {
                const shift: Partial<Record<string, [number, number]>> = {
                  ArrowLeft: [-30, 0],
                  ArrowRight: [30, 0],
                  ArrowUp: [0, -30],
                  ArrowDown: [0, 30],
                };
                const move = shift[event.key];
                if (move !== undefined) {
                  event.preventDefault();
                  setPan((current) => ({ x: current.x + move[0], y: current.y + move[1] }));
                }
                if (event.key === "+" || event.key === "=" || event.key === "NumpadAdd") {
                  event.preventDefault();
                  changeZoom(1.25);
                } else if (event.key === "-" || event.key === "NumpadSubtract") {
                  event.preventDefault();
                  changeZoom(0.8);
                }
              }
        }
      >
        <div
          className={styles.stage}
          style={
            {
              width,
              height,
              left: `calc(50% + ${String(pan.x)}px)`,
              top: `calc(50% + ${String(pan.y)}px)`,
              transform: `translate(-50%, -50%) scale(${String(scale)})`,
              "--tag-scale": Math.min(
                TAG_GROWTH,
                Math.max(Math.min(1, TAG_LIMIT / scale), 1 / scale),
              ),
              "--label-scale": Math.min(1, TAG_LIMIT / scale),
            } as CSSProperties
          }
        >
          {cards.map((card, index) => {
            const box = boxes[index];
            return (
              <div
                key={card.instance}
                className={styles.box}
                data-testid="base-card"
                data-card={small ? undefined : card.instance}
                data-highlighted={highlighted?.has(card.instance) === true ? "" : undefined}
                data-grid-x={box.x / CELL}
                data-grid-y={box.y / CELL}
                data-grid-width={box.width / CELL}
                data-grid-height={box.height / CELL}
                style={{
                  left: box.x - left,
                  top: box.y - top,
                  width: box.width,
                  height: box.height,
                }}
              >
                <span className={styles.center}>
                  <Card
                    cardId={card.cardId}
                    width={CELL}
                    turns={(card as Placement).q}
                    drawn={small ? undefined : CELL * scale}
                  />
                </span>
                {!small && targets?.has(card.instance) && (
                  <button
                    type="button"
                    className={styles.target}
                    aria-label={targets.get(card.instance)?.label}
                    onClick={targets.get(card.instance)?.onPress}
                  />
                )}
                {highlighted?.has(card.instance) === true && (
                  <Tag
                    tag={{ verb: targets?.has(card.instance) === true ? "Steal" : "Action" }}
                    room={box.width}
                  />
                )}
              </div>
            );
          })}
          {preview === null || previewBox === null ? null : (
            <button
              type="button"
              className={`${styles.box} ${styles.preview}`}
              aria-label={nameShowing(PLACING, preview.label)}
              data-offer-preview=""
              data-shows={PLACING}
              data-turns={preview.q}
              data-grid-x={previewBox.x / CELL}
              data-grid-y={previewBox.y / CELL}
              data-grid-width={previewBox.width / CELL}
              data-grid-height={previewBox.height / CELL}
              style={{
                left: previewBox.x - left,
                top: previewBox.y - top,
                width: previewBox.width,
                height: previewBox.height,
              }}
              onPointerDown={keepFromDrag}
              onClick={offer?.onPreview}
            >
              <span className={styles.center}>
                <Card cardId={preview.cardId} width={CELL} turns={preview.q} />
              </span>
            </button>
          )}
          {offer?.cells.map((cell) => (
            <button
              key={`${String(cell.x)},${String(cell.y)}`}
              type="button"
              className={styles.cell}
              aria-label={cell.label}
              data-offer-cell={`${String(cell.x)},${String(cell.y)}`}
              style={{
                left: cell.x * CELL - left,
                top: cell.y * CELL - top,
                width: CELL,
                height: CELL,
              }}
              onPointerDown={keepFromDrag}
              onClick={() => {
                offer.onCell(cell.x, cell.y);
              }}
            />
          ))}
        </div>
      </div>
      {/* Beside the viewport: the scaled stage would hold a fixed dialog in its own box. */}
      {reader}
    </div>
  );
}
