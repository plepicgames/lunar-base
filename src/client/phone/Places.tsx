// The places of a Module being built, on the phone's stage (architecture,
// Phone table, Build): each place is a dashed outline, and the Module lies on
// the place chosen, glowing. A tap on a place chooses it, a tap on the Module
// turns it; neither sends. When the fit would draw a place under 44 px, the
// least zoom draws it at 48 px and one finger pans to the rest; the stage then
// starts with a place in view and brings the whole of the Module in view.

import { useLayoutEffect } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import type { Build } from "../table/build/Build.tsx";
import { layoutOf } from "../table/layout.ts";
import { reveal, type Point } from "./gestures.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import { FIT, type Camera } from "./ui.ts";
import styles from "./phone.module.css";

export type Offer = NonNullable<Build["offer"]>;

/** A place narrower than this is missed by a finger; the stage then zooms until it is `PLACE`. */
const MIN_PLACE = 44;
const PLACE = 48;
/** A least zoom above the threshold under which a camera counts as the fit (1.05). */
const LEAST_ZOOM = 1.06;

/** What a finger came down on. */
export type Target =
  | { readonly kind: "card"; readonly instance: string }
  | { readonly kind: "cell"; readonly x: number; readonly y: number }
  | { readonly kind: "preview" };

export function targetOf(element: Element): Target | null {
  const hit = element.closest<HTMLElement>(
    "[data-offer-preview], [data-offer-cell], [data-instance]",
  );
  if (hit === null) return null;
  if (hit.dataset["offerPreview"] !== undefined) return { kind: "preview" };
  const cell = hit.dataset["offerCell"]?.split(",").map(Number);
  if (cell !== undefined) return { kind: "cell", x: cell[0], y: cell[1] };
  const instance = hit.dataset["instance"];
  return instance === undefined ? null : { kind: "card", instance };
}

/** The least zoom over a fit of `fit` pixels a cell at which a finger can hit every place. */
export function leastZoom(offer: Offer | undefined, fit: number): number {
  return offer !== undefined && fit < MIN_PLACE ? Math.max(PLACE / fit, LEAST_ZOOM) : 1;
}

/** What the stage draws, in cells, and the pixels it has for it. */
interface Frame {
  readonly left: number;
  readonly top: number;
  readonly columns: number;
  readonly rows: number;
  readonly fit: number;
  readonly room: { readonly width: number; readonly height: number };
  readonly pad: number;
}

interface Cells {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The camera with `box` in view, moved as little as that takes. */
function showing(from: Camera, box: Cells, frame: Frame): Camera {
  const cell = frame.fit * from.scale;
  const at = (offset: number, start: number, length: number, all: number, space: number) => {
    const first = (start - all / 2) * cell;
    return reveal(offset, first, first + length * cell, space / 2 - frame.pad);
  };
  return {
    ...from,
    x: at(from.x, box.x - frame.left, box.width, frame.columns, frame.room.width),
    y: at(from.y, box.y - frame.top, box.height, frame.rows, frame.room.height),
  };
}

const keyOf = ({ x, y, q }: { x: number; y: number; q: number }) =>
  `${String(x)},${String(y)},${String(q)}`;

/**
 * Moves the camera when the places come, change or go: to the fit, or at the least zoom to the
 * place nearest to the middle. While zoomed it brings a Module laid or turned wholly in view.
 */
export function usePlacesCamera(
  offer: Offer | undefined,
  frame: Frame,
  drawn: Camera,
  least: number,
  onCamera: (camera: Camera) => void,
): void {
  const { width, height } = frame.room;
  const offered = `${offer?.extent.map(keyOf).join(" ") ?? ""}|${String(width)}x${String(height)}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the places or the stage change
  useLayoutEffect(() => {
    if (width === 0) return;
    const starts = (offer?.cells ?? [])
      .map(({ x, y }) => showing({ ...FIT, scale: least }, { x, y, width: 1, height: 1 }, frame))
      .sort((one, other) => Math.hypot(one.x, one.y) - Math.hypot(other.x, other.y));
    onCamera(least === 1 || starts.length === 0 ? FIT : starts[0]);
  }, [offered]);
  const preview = offer?.preview ?? null;
  const lies = preview === null ? "" : keyOf(preview);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the Module is laid elsewhere or turned
  useLayoutEffect(() => {
    if (preview !== null && drawn.scale > 1) onCamera(showing(drawn, layoutOf(preview, 1), frame));
  }, [lies]);
}

interface PlacesProps {
  readonly offer: Offer;
  /** The cell at the top left of what the stage draws. */
  readonly origin: Point;
  readonly cell: number;
  /** A press from the keyboard; fingers press by the stage's tap. */
  readonly press: (target: Target) => (event: ReactMouseEvent) => void;
}

export function Places({ offer, origin, cell, press }: PlacesProps) {
  const { cells, preview } = offer;
  const box = preview === null ? null : layoutOf(preview, cell);
  return (
    <>
      {cells.map(({ x, y, label }) => (
        <button
          key={`${String(x)},${String(y)}`}
          type="button"
          className={styles.place}
          data-offer-cell={`${String(x)},${String(y)}`}
          aria-label={label}
          style={{
            left: (x - origin.x) * cell,
            top: (y - origin.y) * cell,
            width: cell,
            height: cell,
          }}
          onClick={press({ kind: "cell", x, y })}
        />
      ))}
      {preview !== null && box !== null && (
        <button
          type="button"
          className={`${styles.placed} ${styles.preview}`}
          data-offer-preview=""
          aria-label={preview.label}
          style={{
            left: box.x - origin.x * cell,
            top: box.y - origin.y * cell,
            width: box.width,
            height: box.height,
          }}
          onClick={press({ kind: "preview" })}
        >
          <span className={styles.centred}>
            <PhoneCard cardId={preview.cardId} width={cell} turns={preview.q} />
          </span>
        </button>
      )}
    </>
  );
}
