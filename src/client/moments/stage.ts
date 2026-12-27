// The stage of the moments (architecture, Moments): an update's events are
// shown one after another on a layer over the page. The layer takes no press
// and no screen reader sees it: the log already says each event in words. A
// moment never moves or hides a control, so nothing waits for it.

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { GameState } from "../connection.ts";
import { boxOf, locate, type Box } from "./anchors.ts";
import { slots } from "./queue.ts";
import { fancyOn, watchSwitches } from "./switches.ts";

export type TableEvent = GameState["events"][number];

export interface Stage {
  /** The box of the card, pile or seat that `key` names on the table now, if it is drawn. */
  readonly boxOf: (key: string) => Box | null;
  /** Puts `element` on the layer, runs the animation, and takes the element away at its end. */
  readonly show: (
    element: HTMLElement,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions & { readonly duration: number },
  ) => void;
}

/** Shows one event on the stage. */
type Performer<K extends TableEvent["type"]> = (
  event: Extract<TableEvent, { readonly type: K }>,
  stage: Stage,
) => void;

/** The events that have a moment, and what shows each. */
export type Cast = { readonly [K in TableEvent["type"]]?: Performer<K> };

function layerOn(page: HTMLElement): HTMLElement {
  const layer = document.createElement("div");
  layer.dataset["moments"] = "";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "fixed",
    inset: "0",
    // With the flying cards: over the table, under every dialog and sheet.
    zIndex: "30",
    overflow: "hidden",
    pointerEvents: "none",
  });
  page.append(layer);
  return layer;
}

function perform(cast: Cast, event: TableEvent, stage: Stage): void {
  const performer = cast[event.type] as Performer<TableEvent["type"]> | undefined;
  performer?.(event, stage);
}

/**
 * Show the moments of `news` on the table in `root`. `news` is what happened
 * since the last update: a new array each update, and empty for a history that
 * was restored. The first render shows nothing, and neither does a browser
 * whose fancy visuals are off.
 */
export function useMoments(
  root: RefObject<HTMLElement | null>,
  news: readonly TableEvent[],
  cast: Cast,
): void {
  const seen = useRef(news);
  const cursor = useRef(0);
  const timers = useRef(new Set<number>());
  const layer = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clear = () => {
      for (const timer of timers.current) window.clearTimeout(timer);
      timers.current.clear();
      layer.current?.remove();
      layer.current = null;
    };
    // Switched off while a moment runs: it ends at once.
    const unwatch = watchSwitches(() => {
      if (!fancyOn()) clear();
    });
    return () => {
      unwatch();
      clear();
    };
  }, []);

  useEffect(() => {
    if (news === seen.current) return;
    seen.current = news;
    const table = root.current;
    if (table === null || !fancyOn()) return;
    const shown = news.filter((event) => cast[event.type] !== undefined);
    if (shown.length === 0) return;

    const stage: Stage = {
      boxOf: (key) => {
        const element = locate(table, key);
        return element === null ? null : boxOf(element);
      },
      show: (element, keyframes, options) => {
        layer.current ??= layerOn(document.body);
        layer.current.append(element);
        const leave = () => {
          element.remove();
        };
        // jsdom has no animations: there the element only comes and goes.
        if (typeof element.animate !== "function") {
          const timer = window.setTimeout(
            () => {
              timers.current.delete(timer);
              leave();
            },
            options.duration + (options.delay ?? 0),
          );
          timers.current.add(timer);
          return;
        }
        element.animate(keyframes, options).addEventListener("finish", leave);
      },
    };
    const now = performance.now();
    const next = slots(cursor.current, now, shown.length);
    cursor.current = next.cursor;
    shown.forEach((event, index) => {
      const timer = window.setTimeout(
        () => {
          timers.current.delete(timer);
          perform(cast, event, stage);
        },
        (next.times[index] ?? now) - now,
      );
      timers.current.add(timer);
    });
  }, [news, root, cast]);
}
