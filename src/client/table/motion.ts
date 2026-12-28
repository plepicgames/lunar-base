// Card motion (architecture, Behaviour): an update's events say which cards
// moved. A card travels from where it was drawn to where it now is in about
// 250 ms: measure the old box, render, animate the difference (FLIP). With the
// fancy visuals on, the same motion takes 460 ms and lifts the card on its way. The
// motion is inline `transform` on what the card's button draws, never on the
// button; a card that lands inside
// a scaled or clipped region (a Base) or that has no box of its own (an
// opponent's hand, a pile) is flown as a fixed-position ghost that re-reads its
// destination each frame, so layout that settles during the move cannot leave
// it behind. Nothing waits for a motion: the button is at its final place from
// the start, and a flying picture lets every press through to what it covers. A
// newer update ends the running motion first, so every card is at its final
// place and carries no style.

import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { assetUrl } from "../base.ts";
import type { GameState } from "../connection.ts";
import { DECK_BACK } from "../cards/Card.tsx";
import { boxOf, cardKey, locate, pileKey, seatKey, type Box as Point } from "../moments/anchors.ts";
import { inTheAir, lookNow, MOTION_MS, type Look } from "../moments/flight.ts";
import { reducedMotion } from "../moments/switches.ts";

export { MOTION_MS };

type Event = GameState["events"][number];

type Boxes = ReadonlyMap<string, Point>;

/** The box of a card; one scrolled out of its region has its place at the edge it went past. */
function visibleBoxOf(card: Element): Point {
  const box = boxOf(card);
  const region = card.closest("[data-clips]");
  if (region === null) return box;
  const { top, height } = boxOf(region);
  if (box.top >= top + height) return { ...box, top: top + height - box.height };
  return box.top + box.height <= top ? { ...box, top } : box;
}

/** Where each card, pile and seat panel of the table is now. */
function measure(root: HTMLElement): Map<string, Point> {
  const boxes = new Map<string, Point>();
  const add = (key: string, element: Element) => {
    if (!boxes.has(key)) boxes.set(key, visibleBoxOf(element));
  };
  for (const element of root.querySelectorAll<HTMLElement>("[data-card]")) {
    add(cardKey(element.dataset["card"] ?? ""), element);
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-pile]")) {
    add(pileKey(element.dataset["pile"] ?? ""), element);
  }
  for (const element of root.querySelectorAll<HTMLElement>("[data-seat]")) {
    add(seatKey(Number(element.dataset["seat"])), element);
  }
  // A table with no Deck of its own (the phone's): `locate` says what stands in for it.
  const deck = boxes.has(pileKey("deck")) ? null : locate(root, pileKey("deck"));
  if (deck !== null) add(pileKey("deck"), deck);
  return boxes;
}

interface Move {
  /** The card that moves, or a Station that turns over. */
  readonly instance: string;
  readonly cardId: string;
  readonly from?: string;
  /** Where it was if `from` has no box. */
  readonly or?: string;
  readonly to?: string;
  readonly turn?: boolean;
  /** The seat that acts: its panel stands in for a card with no box (a hidden hand). */
  readonly seat?: number;
  /** The card ends inside a scaled or clipped region: fly it as a ghost. */
  readonly fly?: boolean;
  /** The card leaves the Deck: with the fancy look it turns its face up on the way. */
  readonly drawn?: boolean;
}

function asCard(value: unknown): { instance: string; cardId: string } | null {
  if (typeof value !== "object" || value === null) return null;
  const { instance, cardId } = value as Record<string, unknown>;
  return typeof instance === "string" && typeof cardId === "string" ? { instance, cardId } : null;
}

/** What each event moves. Events with no card on the table give no move. */
function movesOf(event: Event): Move[] {
  const fields = event as unknown as Record<string, unknown>;
  const seat = typeof fields["seat"] === "number" ? fields["seat"] : null;
  const card = asCard(fields["card"]);
  switch (event.type) {
    case "card_drafted":
      return card === null || seat === null
        ? []
        : [
            {
              ...card,
              seat,
              from: cardKey(card.instance),
              or: pileKey("supply"),
              to: seatKey(seat),
            },
          ];
    case "card_drawn":
      return seat === null
        ? []
        : [
            {
              instance: card?.instance ?? `drawn-${String(seat)}`,
              cardId: card?.cardId ?? DECK_BACK,
              seat,
              from: pileKey("deck"),
              to: seatKey(seat),
              drawn: true,
            },
          ];
    case "card_discarded":
    case "card_resold":
    case "agent_discarded":
    case "agent_played":
      return card === null || seat === null
        ? []
        : [{ ...card, seat, from: cardKey(card.instance), to: pileKey("discard") }];
    case "module_built":
      return card === null || seat === null
        ? []
        : [{ ...card, seat, from: cardKey(card.instance), to: seatKey(seat), fly: true }];
    case "station_flipped": {
      const flips = Array.isArray(fields["flips"]) ? (fields["flips"] as unknown[]) : [];
      return flips.flatMap((flip) => {
        const station = asCard((flip as Record<string, unknown> | null)?.["card"]);
        return station === null ? [] : [{ ...station, turn: true }];
      });
    }
    case "stations_exchanged":
    case "box_chosen":
    case "credits_changed":
    case "credits_lost":
    case "action_blocked":
    case "credits_stolen":
    case "deck_reshuffled":
    case "extra_round_started":
    case "game_ended":
    case "game_started":
    case "hand_seen":
    case "influences_revealed":
    case "module_stolen":
    case "shuttles_arrived":
    case "supply_dealt":
    case "text_deferred":
    case "turn_started":
      return [];
  }
}

/** The inline style a motion sets; removed together when it ends. */
const PROPERTIES = ["transform", "transition", "will-change", "visibility", "pointer-events"];

/** Removes the motion's styles, and a transition that began late and would run on without them. */
function stop(elements: readonly HTMLElement[]) {
  for (const element of elements) {
    element.style.setProperty("transition", "none");
    // The fancy look runs as animations of its own.
    for (const animation of element.getAnimations?.() ?? []) animation.cancel();
  }
  // Flush it: without a transition of its own a running one ends.
  elements.at(0)?.getBoundingClientRect();
  for (const element of elements) {
    for (const property of PROPERTIES) element.style.removeProperty(property);
    if (element.getAttribute("style") === "") element.removeAttribute("style");
  }
}

function start(
  element: HTMLElement,
  from: string,
  look: Look,
  schedule: (run: () => void) => void,
) {
  // A card in the air needs frames between its ends: the browser's own animation draws them.
  if (look.lift > 0 && typeof element.animate === "function") {
    element.style.setProperty("will-change", "transform");
    element.animate(
      [
        { transform: from },
        { transform: `${midway(from)} ${inTheAir(look, 0.5)}` },
        { transform: "none" },
      ],
      { duration: look.ms, easing: look.easing },
    );
    return;
  }
  element.style.setProperty("transform", from);
  element.style.setProperty("will-change", "transform");
  // Flush the start state so the transition has something to leave from.
  element.getBoundingClientRect();
  element.style.setProperty("transition", `transform ${String(look.ms)}ms ${look.easing}`);
  schedule(() => {
    element.style.setProperty("transform", "");
  });
}

/** Half of a `translate(xpx, ypx)`; a turn in place has no way to halve. */
function midway(from: string): string {
  const way = /^translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(from);
  if (way === null) return "";
  return `translate(${String(Number(way[1]) / 2)}px, ${String(Number(way[2]) / 2)}px)`;
}

function ghostOf(cardId: string, at: Point): HTMLElement {
  const ghost = document.createElement("span");
  ghost.dataset["motionGhost"] = "";
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${String(at.left)}px`,
    top: `${String(at.top)}px`,
    width: `${String(at.width)}px`,
    height: `${String(at.height)}px`,
    pointerEvents: "none",
    zIndex: "30",
  });
  const image = document.createElement("img");
  image.src = assetUrl(`cards/w240/${cardId}.webp`);
  image.alt = "";
  image.draggable = false;
  Object.assign(image.style, { width: "100%", height: "100%", borderRadius: "6px" });
  ghost.append(image);
  return ghost;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The size of a flying card that neither leaves nor reaches a drawn card. */
const SMALL_CARD = { left: 0, top: 0, width: 50, height: 70 };

/** A box of the size of `like`, times `scale`, around the middle of `box`. */
function shaped(box: Point, like: Point, scale = 1): Point {
  const [width, height] = [like.width * scale, like.height * scale];
  return {
    left: box.left + (box.width - width) / 2,
    top: box.top + (box.height - height) / 2,
    width,
    height,
  };
}

/** A card seen from its edge, as it is halfway through turning over. */
const TURN_IN_DEPTH = "perspective(600px) rotateY(90deg)";

/**
 * Move `ghost` from `from` to wherever `resolve` says the destination is, one
 * frame at a time. The destination is read every frame: layout that settles
 * during the move (the Base re-fits, the hand shrinks) moves it, and the ghost
 * follows. Fixed positioning keeps it clear of scaled and clipped parents.
 */
function fly(
  ghost: HTMLElement,
  from: Point,
  resolve: () => Point | null,
  look: Look,
  frames: number[],
): void {
  const startedAt = performance.now();
  let to = resolve() ?? from;
  const tick = () => {
    const t = Math.min(1, (performance.now() - startedAt) / look.ms);
    const eased = 1 - (1 - t) * (1 - t);
    if (look.lift > 0) {
      // Over the table it casts a shadow, which grows with its height.
      const up = Math.sin(Math.PI * eased);
      ghost.style.transform = t < 1 ? inTheAir(look, eased) : "";
      ghost.style.filter =
        t < 1 ? `drop-shadow(0 ${String(14 * up)}px ${String(12 * up)}px rgb(0 0 0 / 55%))` : "";
    }
    to = resolve() ?? to;
    Object.assign(ghost.style, {
      left: `${String(lerp(from.left, to.left, eased))}px`,
      top: `${String(lerp(from.top, to.top, eased))}px`,
      width: `${String(lerp(from.width, to.width, eased))}px`,
      height: `${String(lerp(from.height, to.height, eased))}px`,
    });
    if (t < 1) frames.push(window.requestAnimationFrame(tick));
  };
  frames.push(window.requestAnimationFrame(tick));
}

/**
 * Animate the cards that `events` moved. `events` is the latest update's
 * events: a new array each update. The first render and a reduced-motion
 * setting animate nothing.
 */
export function useCardMotion(
  root: RefObject<HTMLElement | null>,
  events: readonly Event[],
  {
    flown = false,
    when,
  }: {
    /** Every card flies as a ghost: for a table whose regions all clip or scale (the phone's). */
    readonly flown?: boolean;
    /** Asked at each update: no card moves while it says no. */
    readonly when?: () => boolean;
  } = {},
) {
  const seen = useRef<readonly Event[]>(events);
  const boxes = useRef<Boxes>(new Map());
  const running = useRef<(() => void) | null>(null);
  const settling = useRef(0);

  // The boxes of the table before an update are those it settled into: layout
  // moves without a render (images load, the Base re-fits, the window resizes),
  // so keep them fresh while no card is moving.
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    const refresh = () => {
      if (running.current === null) boxes.current = measure(element);
    };
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);
    element.addEventListener("load", refresh, true);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refresh);
    observer?.observe(element);
    for (const region of element.querySelectorAll("section")) observer?.observe(region);
    return () => {
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
      element.removeEventListener("load", refresh, true);
      observer?.disconnect();
      window.cancelAnimationFrame(settling.current);
    };
  }, [root]);

  useLayoutEffect(() => {
    const element = root.current;
    if (element === null) return;
    // After an update, and after its motion, take the boxes the layout settles into.
    const settle = () => {
      window.cancelAnimationFrame(settling.current);
      settling.current = window.requestAnimationFrame(() => {
        if (running.current === null) boxes.current = measure(element);
      });
    };
    if (events === seen.current) {
      // Not a new update: keep the old boxes while cards are still moving.
      if (running.current === null) boxes.current = measure(element);
      return;
    }
    seen.current = events;
    running.current?.();
    running.current = null;
    const next = measure(element);
    const before = boxes.current;
    boxes.current = next;
    settle();
    if (reducedMotion() || when?.() === false) return;
    const look = lookNow();

    const touched: HTMLElement[] = [];
    const ghosts: HTMLElement[] = [];
    const frames: number[] = [];
    const schedule = (run: () => void) => {
      frames.push(window.requestAnimationFrame(run));
    };
    for (const move of events.flatMap(movesOf)) {
      const target = element.querySelector<HTMLElement>(
        `[data-card="${CSS.escape(move.instance)}"]`,
      );
      if (move.turn === true) {
        if (target !== null) {
          start(target, look.lift > 0 ? TURN_IN_DEPTH : "scaleX(0)", look, schedule);
          touched.push(target);
        }
        continue;
      }
      // An opponent's hand card has no box: its seat panel is where it was. A
      // card of a Supply that is not drawn (the phone's is in a sheet) was at its pile.
      const source = before.get(move.from ?? "");
      // Only a drawn card has the shape of a card: a pile may be a button.
      const drawnAt = move.from?.startsWith("card:") === true ? source : undefined;
      const left =
        source ??
        (move.or === undefined ? undefined : before.get(move.or)) ??
        (move.seat === undefined ? undefined : before.get(seatKey(move.seat)));
      const destination = move.to ?? "";
      // A card that is now drawn somewhere moves itself; one that is not
      // (a Discard, an opponent's hand) moves as a ghost to its pile or panel.
      const to = target === null ? next.get(destination) : next.get(cardKey(move.instance));
      if (left === undefined || to === undefined) continue;
      // Where every card flies, a pile or a seat is a button of another shape:
      // the picture keeps the shape of a card and goes from and to its middle.
      const size = !flown ? null : target !== null ? to : (drawnAt ?? SMALL_CARD);
      const from = size === null || drawnAt !== undefined ? left : shaped(left, size);
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (dx === 0 && dy === 0) continue;
      if (target !== null && move.fly !== true && !flown) {
        for (const drawn of target.children) {
          if (!(drawn instanceof HTMLElement)) continue;
          drawn.style.setProperty("pointer-events", "none");
          const way = `translate(${String(dx)}px, ${String(dy)}px)`;
          // A card of the Deck lies face down: it turns up as it leaves.
          const turned = move.drawn === true && look.lift > 0 ? ` ${TURN_IN_DEPTH}` : "";
          start(drawn, `${way}${turned}`, look, schedule);
          touched.push(drawn);
        }
        continue;
      }
      const ghost = ghostOf(move.cardId, from);
      document.body.append(ghost);
      ghosts.push(ghost);
      if (target !== null) {
        // The real card waits, unseen, where it lands; the ghost arrives on it.
        target.style.setProperty("visibility", "hidden");
        touched.push(target);
      }
      fly(
        ghost,
        from,
        () => {
          const now =
            target !== null
              ? element.querySelector(`[data-card="${CSS.escape(move.instance)}"]`)
              : locate(element, destination);
          if (now === null) return null;
          return size === null || target !== null ? boxOf(now) : shaped(boxOf(now), size, 0.6);
        },
        look,
        frames,
      );
    }
    if (touched.length === 0 && ghosts.length === 0) return;

    let timer = 0;
    const end = () => {
      window.clearTimeout(timer);
      for (const frame of frames) window.cancelAnimationFrame(frame);
      stop(touched);
      for (const ghost of ghosts) ghost.remove();
      if (running.current === end) {
        running.current = null;
        settle();
      }
    };
    running.current = end;
    timer = window.setTimeout(end, look.ms + 30);
  });

  useLayoutEffect(
    () => () => {
      running.current?.();
      running.current = null;
    },
    [],
  );
}
