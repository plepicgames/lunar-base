// What the table tells the moon scene: how large your Base is, and that a shuttle arrives.
// The table says it whether or not a scene is drawn. This file holds no three.js.

import { useEffect } from "react";

/** The part of the scene that hears the table: `Moon` of `moon.ts` is one. */
export interface Hearer {
  readonly settle: (modules: number) => void;
  readonly land: () => void;
}

let modules = 0;
let hearer: Hearer | null = null;

/** Your Base has this many Modules. */
export function baseHas(count: number): void {
  if (count === modules) return;
  modules = count;
  hearer?.settle(count);
}

/** A shuttle arrives for one player. */
export function shuttleLands(): void {
  hearer?.land();
}

/** A scene that starts hears the Base as it is now. The result ends the hearing. */
export function listen(to: Hearer): () => void {
  hearer = to;
  to.settle(modules);
  return () => {
    if (hearer === to) hearer = null;
  };
}

/** The table tells the scene the size of the Base of the player at this browser. */
export function useSceneBase(count: number): void {
  useEffect(() => {
    baseHas(count);
  }, [count]);
}

/** For tests. */
export function resetNews(): void {
  modules = 0;
  hearer = null;
}
