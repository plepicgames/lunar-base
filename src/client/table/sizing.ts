// The sizes of the picture table that follow the window (architecture, Screens). A list names media
// queries, and the first that matches decides.

import { useSyncExternalStore } from "react";

export type Sizes<Size> = readonly (readonly [query: string, size: Size])[];

/** The large windows, where cards and text grow. */
export const LARGEST = "(min-width: 2240px) and (min-height: 1250px)";
export const LARGE = "(min-width: 1760px) and (min-height: 1000px)";

/**
 * A window too small to hold the whole table, as a zoom of 200 % or 400 % leaves it. The table is
 * one column there and the page scrolls (`data-column`). In pixels: a larger font of the browser
 * makes no window small.
 */
export const SMALL = "(width < 768px), (height < 614px), (width < 1024px) and (height < 900px)";
export const COLUMN: Sizes<boolean> = [[SMALL, true]];

/** The opponents lie in rows, and your own answer has its place under your counters. */
export const STACKED: Sizes<boolean> = [
  ["(max-width: 63.99rem)", true],
  [SMALL, true],
];

/** The first pointer is a finger: the controls take a press on 44 x 44 px (`data-coarse`). */
export const COARSE: Sizes<boolean> = [["(pointer: coarse)", true]];

function subscribe<Size>(sizes: Sizes<Size>, onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const lists = sizes.map(([query]) => window.matchMedia(query));
  for (const list of lists) list.addEventListener("change", onChange);
  return () => {
    for (const list of lists) list.removeEventListener("change", onChange);
  };
}

/** The size for this window, `other` when no query matches, `unknown` without `matchMedia`. */
export function useSize<Size>(sizes: Sizes<Size>, other: Size, unknown: Size): Size {
  return useSyncExternalStore(
    (onChange) => subscribe(sizes, onChange),
    () => {
      if (typeof window.matchMedia !== "function") return unknown;
      return sizes.find(([query]) => window.matchMedia(query).matches)?.[1] ?? other;
    },
    () => unknown,
  );
}

/**
 * The width of a card in the hand. The fan is twice as tall, and what it takes the Base loses: at
 * 1920 x 1080 and 2560 x 1440 a wider card would make a Base of six players smaller.
 */
export const HAND: Sizes<number> = [
  [SMALL, 64],
  ["(max-height: 759px)", 64],
  ["(max-height: 800px)", 73],
  ["(max-width: 79.99rem)", 80],
  [LARGEST, 156],
  [LARGE, 126],
];
export const HAND_ORDINARY = 100;
/** Where there is no `matchMedia` to ask. */
export const HAND_CARD_WIDTH = 110;

/** How much larger than 16 px the text of the table is. */
export const TEXT: Sizes<number> = [
  [LARGEST, 1.25],
  [LARGE, 1.125],
];

/** The widest a card of a fitted Base is drawn: a large window has room for more than the 135 px. */
export const BASE: Sizes<number> = [[LARGE, 190]];
export const BASE_CARD_WIDTH = 135;
