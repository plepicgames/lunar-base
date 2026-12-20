import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FocusEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { Card } from "../cards/Card.tsx";
import { isPhone, useForFingers, useViewportClass } from "../viewport.ts";
import { clampScale, follow, shiftInto, type Point } from "./gestures.ts";
import { layoutOf, type Placement } from "./layout.ts";
import { ZoomDialog } from "./Log.tsx";
import { BUTTON, CARD, useGestures } from "./useGestures.ts";
import styles from "./BaseView.module.css";

type Base = GameView["players"][number]["base"];
const CELL = 90;
const PAD = 18;
/** Beside the lane of the buttons each pixel counts: the room of a glow's ring and no more. */
const TIGHT_PAD = 8;
/** The scale at which a cell is as wide as a finger needs (`--tap-min`, 44 px). */
const FINGER_SCALE = 44 / CELL;

/** What a pending decision offers on this Base: cells to pick and a card not yet in it. */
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
  /** Instances of cards to mark: a pending decision points at them. */
  readonly highlighted?: ReadonlySet<string>;
  readonly offer?: Offer;
  readonly targets?: ReadonlyMap<string, { label: string; onPress: () => void }>;
  /** Names the button that shows the side of the Station that is down, when the view carries it. */
  readonly lookLabel?: string;
}

/**
 * Does nothing: the viewport hears the click. Chromium gives a tap to the nearest element
 * that takes clicks, so without it a tap on a small Station goes to the button at its foot.
 * On the image and not on the box, which holds that button and so would not count.
 */
const takesTaps = () => undefined;

const FITTED = { zoom: null, pan: { x: 0, y: 0 } };

export function BaseView({
  base,
  small = false,
  highlighted,
  offer,
  targets,
  lookLabel,
}: BaseViewProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const windowClass = useViewportClass();
  const fingers = useForFingers();
  const [size, setSize] = useState({ width: small ? 130 : 600, height: small ? 80 : 360 });
  // A null zoom is the one that fits the Base.
  const [{ zoom, pan }, setCamera] = useState<{ zoom: number | null; pan: Point }>(FITTED);
  const [looking, setLooking] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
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
  const padding = small ? 3 : fingers ? TIGHT_PAD : PAD;
  const fit = Math.min(
    1.5,
    (size.width - padding * 2) / width,
    (size.height - padding * 2) / height,
  );
  // Places and Modules that answer are never drawn smaller than a finger needs:
  // those that do not fit then are reached by a drag.
  const answers = offer !== undefined || (targets?.size ?? 0) > 0;
  const least = fingers && answers ? FINGER_SCALE : undefined;
  const drawnAt = (chosen: number | null) => Math.max(chosen ?? fit, least ?? 0);
  const scale = drawnAt(zoom);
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

  const changeZoom = (factor: number) => {
    setCamera((current) => ({ ...current, zoom: clampScale(scale * factor, least) }));
  };
  const read = (pressed: Element) => {
    const instance = pressed.closest<HTMLElement>(CARD)?.dataset.card;
    if (instance === undefined) return;
    // Safari does not focus a button on a tap, and the focus returns to what had it.
    const origin = pressed.closest<HTMLElement>(BUTTON) ?? viewport.current;
    origin?.focus({ preventScroll: true });
    setReading(instance);
  };
  // After a tap the Base stays where the finger left it.
  const showFocused = ({ target, currentTarget }: FocusEvent) => {
    if (!target.matches(":focus-visible")) return;
    const shift = shiftInto(target.getBoundingClientRect(), currentTarget.getBoundingClientRect());
    setCamera(({ zoom, pan }) => ({ zoom, pan: { x: pan.x + shift.x, y: pan.y + shift.y } }));
  };
  const { byTouch, handlers } = useGestures({
    onMove: (before, after) => {
      setCamera((current) => {
        const camera = { scale: drawnAt(current.zoom), pan: current.pan };
        const next = follow(camera, before, after, least);
        return { zoom: before.length > 1 ? next.scale : current.zoom, pan: next.pan };
      });
    },
    onRead: read,
  });
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element || small) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setCamera((current) => ({
        ...current,
        zoom: clampScale(
          Math.max(current.zoom ?? fit, least ?? 0) * (event.deltaY < 0 ? 1.1 : 1 / 1.1),
          least,
        ),
      }));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
    };
  }, [fit, least, small]);
  // The pane of an upright phone is too low for a fourth button in the lane, so it
  // stays on the card there, and `--drawn` keeps it as large as a finger needs.
  const lookInLane = fingers && windowClass !== "compact";
  const lookButton = (className: string) =>
    small || lookLabel === undefined || other === null ? null : (
      <button
        type="button"
        className={className}
        aria-label={lookLabel}
        style={{ "--drawn": scale } as CSSProperties}
        onClick={() => {
          setLooking(true);
        }}
      >
        <span>Other side</span>
      </button>
    );
  return (
    <div
      className={`${styles.view} ${small ? styles.small : ""}`}
      data-fingers={fingers && !small ? (isPhone(windowClass) ? "phone" : "tablet") : undefined}
    >
      {!small && (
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
              setCamera(FITTED);
            }}
          >
            Fit
          </button>
          {lookInLane && lookButton(styles.lookInLane)}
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
        {...(small ? undefined : handlers)}
        onFocus={fingers && !small ? showFocused : undefined}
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
                  setCamera((current) => ({
                    ...current,
                    pan: { x: current.pan.x + move[0], y: current.pan.y + move[1] },
                  }));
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
          style={{
            width,
            height,
            left: `calc(50% + ${String(pan.x)}px)`,
            top: `calc(50% + ${String(pan.y)}px)`,
            transform: `translate(-50%, -50%) scale(${String(scale)})`,
          }}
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
                <span className={styles.center} onClick={small ? undefined : takesTaps}>
                  <Card cardId={card.cardId} width={CELL} turns={(card as Placement).q} />
                </span>
                {!small && targets?.has(card.instance) && (
                  <button
                    type="button"
                    className={styles.target}
                    aria-label={targets.get(card.instance)?.label}
                    onClick={(event) => {
                      if (byTouch()) read(event.currentTarget);
                      else targets.get(card.instance)?.onPress();
                    }}
                  />
                )}
                {!lookInLane && card.instance === station.instance && lookButton(styles.look)}
              </div>
            );
          })}
          {preview === null || previewBox === null ? null : (
            <button
              type="button"
              className={`${styles.box} ${styles.preview}`}
              aria-label={preview.label}
              data-offer-preview=""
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
              onClick={() => {
                offer.onCell(cell.x, cell.y);
              }}
            />
          ))}
        </div>
      </div>
      {cards
        .filter((card) => card.instance === reading)
        .map((card) => (
          <ZoomDialog
            key={card.instance}
            cardId={card.cardId}
            action={targets?.get(card.instance)}
            onClose={() => {
              setReading(null);
            }}
          />
        ))}
      {looking && other !== null && (
        <ZoomDialog
          cardId={other}
          onClose={() => {
            setLooking(false);
          }}
        />
      )}
    </div>
  );
}
