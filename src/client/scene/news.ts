// What the table tells the chart behind it: where the moonlight belongs, where your Base lies and
// how large it is, where something was built, and where the shuttles arrive. The table says it
// whether or not a chart is drawn. Points are fractions of the window, y from the top.

import { useEffect, type RefObject } from "react";

/** The part of the scene that hears the table: `Chart` of `chart.ts` is one. */
export interface Hearer {
  readonly light: (x: number, y: number) => void;
  readonly plateau: (x: number, y: number, size: number) => void;
  readonly ring: (x: number, y: number) => void;
  readonly land: (x: number, y: number) => void;
}

/** A box of the window in pixels, as the moments measure it. */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

type Point = readonly [x: number, y: number];

/** A Base of this many Modules is as large as the chart shows one. */
const LARGE_BASE = 12;

let lit: Point | null = null;
let base: readonly [x: number, y: number, size: number] | null = null;
let hearer: Hearer | null = null;

function middle({ left, top, width, height }: Box): Point {
  const wide = window.innerWidth || 1;
  const high = window.innerHeight || 1;
  return [(left + width / 2) / wide, (top + height / 2) / high];
}

/** The moonlight goes to the player whose turn it is: `box` is that player's place on the table. */
export function lightOn(box: Box): void {
  lit = middle(box);
  hearer?.light(...lit);
}

/** Your Base lies in `box` and has `modules` Modules. */
export function baseIn(box: Box, modules: number): void {
  const [x, y] = middle(box);
  const size = Math.min(1, modules / LARGE_BASE);
  if (base !== null && base[0] === x && base[1] === y && base[2] === size) return;
  base = [x, y, size];
  hearer?.plateau(x, y, size);
}

/** A Module was built in `box`. */
export function builtIn(box: Box): void {
  hearer?.ring(...middle(box));
}

/** A shuttle arrives for the player whose credits are in `box`. */
export function shuttleTo(box: Box): void {
  hearer?.land(...middle(box));
}

/** A scene that starts hears where the light and the Base are now. The result ends the hearing. */
export function listen(to: Hearer): () => void {
  hearer = to;
  if (lit !== null) to.light(...lit);
  if (base !== null) to.plateau(...base);
  return () => {
    if (hearer === to) hearer = null;
  };
}

/**
 * The table tells the scene where the Base of the player at this browser lies, in the part of
 * `root` marked `data-scene-base`, and how many Modules it has. It says so again when the window
 * changes.
 */
export function useSceneBase(root: RefObject<HTMLElement | null>, modules: number): void {
  useEffect(() => {
    const tell = () => {
      const place = root.current?.querySelector("[data-scene-base]");
      if (place) baseIn(place.getBoundingClientRect(), modules);
    };
    tell();
    window.addEventListener("resize", tell);
    return () => {
      window.removeEventListener("resize", tell);
    };
  }, [root, modules]);
}

/** For tests. */
export function resetNews(): void {
  lit = null;
  base = null;
  hearer = null;
}
