// The stage of the moments (architecture, Moments): an update's events are
// shown one after another on a layer over the page. The layer takes no press
// and no screen reader sees it: the log already says each event in words. A
// moment never moves or hides a control, so nothing waits for it.

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { GameState } from "../connection.ts";
import { boxOf, locate, type Box } from "./anchors.ts";
import { slots } from "./queue.ts";
import { sparksOn } from "./sparks.ts";
import { play } from "./sound.ts";
import { fancyOn, soundWanted, watchSwitches } from "./switches.ts";
import { leadOf, voiceOf, type Voices } from "./voices.ts";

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
  /**
   * Animates what `key` names where it stands on the table: a look that comes
   * and goes, and never a change of its place. Nothing is left on the element.
   */
  readonly pulse: (key: string, keyframes: Keyframe[], options: KeyframeAnimationOptions) => void;
  /** `count` sparks of `colour` fly out from a point of the window. */
  readonly sparks: (x: number, y: number, colour: string, count: number) => void;
  /** Runs `run` after `ms`, unless the moments end before. */
  readonly later: (ms: number, run: () => void) => void;
  /**
   * The box of the dialog or sheet that lies over the table now, if one does.
   * For `ms` from now the layer is drawn over it: for the one moment that
   * belongs on the result of the game. The layer still takes no press.
   */
  readonly over: (ms: number) => Box | null;
}

/** Shows one event on the stage. */
type Performer<K extends TableEvent["type"]> = (
  event: Extract<TableEvent, { readonly type: K }>,
  stage: Stage,
) => void;

/** The events that have a moment, and what shows each. */
export type Cast = { readonly [K in TableEvent["type"]]?: Performer<K> };

/** One cast of several: an event that is in more than one gets each of its moments, in their order. */
export function joined(...casts: readonly Cast[]): Cast {
  const all: Partial<Record<TableEvent["type"], Performer<TableEvent["type"]>>> = {};
  for (const cast of casts) {
    for (const [type, performer] of Object.entries(cast) as [
      TableEvent["type"],
      Performer<TableEvent["type"]>,
    ][]) {
      const before = all[type];
      all[type] =
        before === undefined
          ? performer
          : (event, stage) => {
              before(event, stage);
              performer(event, stage);
            };
    }
  }
  return all as Cast;
}

const UNDER_DIALOGS = "30";
/** Over the result of the game: the highest dialog or sheet of either table is at 100. */
const OVER_DIALOGS = "110";

function layerOn(page: HTMLElement): HTMLElement {
  const layer = document.createElement("div");
  layer.dataset["moments"] = "";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "fixed",
    inset: "0",
    // With the flying cards: over the table, under every dialog and sheet.
    zIndex: UNDER_DIALOGS,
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
 * Show the moments of `news` on the table in `root`, and play their sounds.
 * `news` is what happened since the last update: a new array each update, and
 * empty for a history that was restored. The first render shows and plays
 * nothing. The two switches of the browser are apart: with the fancy visuals
 * off nothing is shown, with the sound off nothing is heard, and a sound comes
 * when its moment would.
 */
export function useMoments(
  root: RefObject<HTMLElement | null>,
  news: readonly TableEvent[],
  {
    cast,
    voices,
    you,
    covered,
  }: {
    readonly cast: Cast;
    readonly voices: Voices;
    readonly you: number | null;
    /** Says that something lies over the table now: a moment is then not shown, and its sound still plays. */
    readonly covered?: () => boolean;
  },
): void {
  const seen = useRef(news);
  const cursor = useRef(0);
  const timers = useRef(new Set<number>());
  /** The sounds that wait for their time: apart from `timers`, which are the moments'. */
  const calls = useRef(new Set<number>());
  const layer = useRef<HTMLElement | null>(null);
  const pulses = useRef(new Set<Animation>());
  const sparks = useRef(
    sparksOn(() => {
      layer.current ??= layerOn(document.body);
      return layer.current;
    }),
  );

  useEffect(() => {
    const clear = () => {
      for (const timer of timers.current) window.clearTimeout(timer);
      timers.current.clear();
      for (const pulse of pulses.current) pulse.cancel();
      pulses.current.clear();
      sparks.current.stop();
      layer.current?.remove();
      layer.current = null;
    };
    // Switched off while a moment runs: it ends at once. The sounds that wait are not its
    // business: a sound that is no longer wanted when its time comes is not played.
    const unwatch = watchSwitches(() => {
      if (!fancyOn()) clear();
    });
    const waiting = calls.current;
    return () => {
      unwatch();
      clear();
      for (const call of waiting) window.clearTimeout(call);
      waiting.clear();
    };
  }, []);

  useEffect(() => {
    if (news === seen.current) return;
    seen.current = news;
    const table = root.current;
    if (table === null) return;
    const [looks, heard] = [fancyOn() && covered?.() !== true, soundWanted()];
    const shown = news.flatMap((event) => {
      const visible = looks && cast[event.type] !== undefined;
      const sound = heard ? voiceOf(voices, event, you) : null;
      return visible || sound !== null ? [{ event, visible, sound }] : [];
    });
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
      pulse: (key, keyframes, options) => {
        const element = locate(table, key);
        if (element === null || typeof element.animate !== "function") return;
        const pulse = element.animate(keyframes, options);
        pulses.current.add(pulse);
        pulse.addEventListener("finish", () => pulses.current.delete(pulse));
      },
      later: (ms, run) => {
        const timer = window.setTimeout(() => {
          timers.current.delete(timer);
          run();
        }, ms);
        timers.current.add(timer);
      },
      over: (ms) => {
        const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
        const top = dialogs[dialogs.length - 1];
        if (top === undefined) return null;
        layer.current ??= layerOn(document.body);
        const raised = layer.current;
        raised.style.zIndex = OVER_DIALOGS;
        stage.later(ms, () => {
          raised.style.zIndex = UNDER_DIALOGS;
        });
        return boxOf(top);
      },
      sparks: (x, y, colour, count) => {
        // Only where the browser draws: jsdom has neither animations nor a canvas.
        if (typeof table.animate === "function") sparks.current.burst(x, y, colour, count);
      },
    };
    const now = performance.now();
    const next = slots(cursor.current, now, shown.length);
    cursor.current = next.cursor;
    shown.forEach(({ event, visible, sound }, index) => {
      const wait = (next.times[index] ?? now) - now;
      if (visible) {
        const timer = window.setTimeout(() => {
          timers.current.delete(timer);
          perform(cast, event, stage);
        }, wait);
        timers.current.add(timer);
      }
      if (sound !== null) {
        const call = window.setTimeout(() => {
          calls.current.delete(call);
          play(sound, leadOf(sound, looks));
        }, wait);
        calls.current.add(call);
      }
    });
  }, [news, root, cast, voices, you, covered]);
}
