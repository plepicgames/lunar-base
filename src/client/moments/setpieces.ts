// What one player does to another (architecture, Moments): a Module is stolen,
// credits are stolen, an action is blocked, Stations are exchanged, a hand is
// looked at. Each shows who did it to whom, and a stamp says it in a word, so
// that colour is never the only sign.

import { assetUrl } from "../base.ts";
import { cardKey, seatKey, type Box } from "./anchors.ts";
import type { Cast, Stage } from "./stage.ts";
import { middle, thrown, type Point } from "./throw.ts";

export const STEAL_MS = 700;
export const STAMP_MS = 1100;
const SWAP_MS = 760;
/** The action is on its way to the shield for this long. */
export const BOLT_MS = 200;
const SHIELD_MS = 600;

const HARM = "var(--achievement)";
const GAIN = "var(--credit)";
const GUARD = "var(--influence)";
/** The orange of the Influences as a number: the canvas of the sparks reads no variable. */
const GUARD_LIGHT = "#f4804e";

/** A word that is stamped on a part of the table and fades. */
export function stamp(box: Box, word: string, colour: string, delay: number, stage: Stage): void {
  const mark = document.createElement("span");
  mark.dataset["stamp"] = word;
  mark.textContent = word;
  // Whole inside the window: a narrow panel at its edge would cut the word.
  // About as wide as what it is stamped on, so that a narrow tab of the phone table keeps its
  // neighbours; never too small to read.
  const letters = word.length * 0.72 + 1.6;
  const size = Math.max(11, Math.min(20, window.innerWidth * 0.042, (box.width * 1.15) / letters));
  const half = letters * size * 0.5;
  const centre = middle(box);
  const x = Math.min(
    Math.max(centre.x, half + 4),
    Math.max(half + 4, window.innerWidth - half - 4),
  );
  // A second word on the same part goes under the first.
  const taken = [...document.querySelectorAll<HTMLElement>("[data-stamp]")].filter(
    (other) => Math.abs(Number.parseFloat(other.style.left) - x) < half,
  ).length;
  const at = { x, y: Math.max(centre.y, size * 1.4) + taken * size * 2 };
  Object.assign(mark.style, {
    position: "absolute",
    left: `${String(at.x)}px`,
    top: `${String(at.y)}px`,
    padding: "0.15em 0.6em",
    border: `3px solid ${colour}`,
    borderRadius: "0.35em",
    background: "var(--space-900)",
    color: "var(--paper)",
    font: `800 ${String(size)}px/1.2 inherit`,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
    willChange: "transform, opacity",
    opacity: "0",
  });
  const at0 = "translate(-50%, -50%) rotate(-8deg)";
  stage.show(
    mark,
    [
      { transform: `${at0} scale(2.2)`, opacity: 0 },
      { transform: `${at0} scale(1)`, opacity: 1, offset: 0.16 },
      { transform: `${at0} scale(1)`, opacity: 1, offset: 0.75 },
      { transform: `${at0} scale(0.96)`, opacity: 0 },
    ],
    { duration: STAMP_MS, delay, easing: "ease-out" },
  );
}

/** The panel of a player lights up in `colour` for a moment. */
export function flash(seat: number, colour: string, delay: number, stage: Stage): void {
  stage.pulse(
    seatKey(seat),
    [
      { filter: "none" },
      { filter: `drop-shadow(0 0 10px ${colour}) drop-shadow(0 0 2px ${colour})`, offset: 0.25 },
      { filter: "none" },
    ],
    { duration: 620, delay, easing: "ease-out" },
  );
}

function picture(cardId: string, width: number): HTMLElement {
  const image = document.createElement("img");
  image.src = assetUrl(`cards/w240/${cardId}.webp`);
  image.alt = "";
  image.draggable = false;
  Object.assign(image.style, {
    width: `${String(width)}px`,
    borderRadius: `${String(width * 0.06)}px`,
    boxShadow: `0 0 14px ${HARM}`,
  });
  return image;
}

/** A light that carries something unseen from one player to another. */
function orb(colour: string): HTMLElement {
  const one = document.createElement("span");
  Object.assign(one.style, {
    width: "22px",
    height: "22px",
    borderRadius: "50%",
    background: `radial-gradient(circle, var(--paper) 15%, ${colour} 60%, transparent 72%)`,
    boxShadow: `0 0 14px ${colour}`,
  });
  return one;
}

/** A streak of light that lies along its way. */
export function streak(length: number, colour: string): HTMLElement {
  const one = document.createElement("span");
  Object.assign(one.style, {
    width: `${String(length)}px`,
    height: "4px",
    borderRadius: "2px",
    background: `linear-gradient(90deg, transparent, ${colour} 70%, var(--paper))`,
    boxShadow: `0 0 8px ${colour}`,
  });
  return one;
}

/** Flies `element` straight from `from` to `to`, turned along the way, and takes it away. */
export function shot(
  element: HTMLElement,
  from: Point,
  to: Point,
  { ms, delay, fades }: { ms: number; delay: number; fades: boolean },
  stage: Stage,
): void {
  const turn = `rotate(${String(Math.atan2(to.y - from.y, to.x - from.x))}rad)`;
  Object.assign(element.style, {
    position: "absolute",
    left: `${String(from.x)}px`,
    top: `${String(from.y)}px`,
    willChange: "transform, opacity",
    opacity: "0",
  });
  stage.show(
    element,
    [
      { transform: `translate(-50%, -50%) ${turn}`, opacity: 1 },
      {
        transform: `translate(-50%, -50%) translate(${String(to.x - from.x)}px, ${String(to.y - from.y)}px) ${turn}`,
        opacity: fades ? 0 : 1,
      },
    ],
    { duration: ms, delay, easing: fades ? "ease-out" : "ease-in" },
  );
}

/**
 * The action flies from the player at the card that guards, meets a shield
 * before it and is thrown back: a block is a thing that is hit, not a word.
 */
function deflect(from: Point, guard: Box, stage: Stage): void {
  const centre = middle(guard);
  const [dx, dy] = [centre.x - from.x, centre.y - from.y];
  const far = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / far, dy / far];
  // The shield stands off the card, on the side the action comes from.
  const reach = Math.hypot(guard.width, guard.height) / 2 + 14;
  const hit = { x: centre.x - ux * reach, y: centre.y - uy * reach };

  const bolt = streak(46, GUARD_LIGHT);
  bolt.dataset["bolt"] = "";
  shot(bolt, from, hit, { ms: BOLT_MS, delay: 0, fades: false }, stage);

  // An arc of a ring around the card: the part that faces the action.
  const shield = document.createElement("span");
  shield.dataset["shield"] = "";
  const size = reach * 2;
  Object.assign(shield.style, {
    position: "absolute",
    left: `${String(centre.x)}px`,
    top: `${String(centre.y)}px`,
    width: `${String(size)}px`,
    height: `${String(size)}px`,
    boxSizing: "border-box",
    borderRadius: "50%",
    border: "5px solid transparent",
    borderLeftColor: GUARD_LIGHT,
    filter: `drop-shadow(0 0 10px ${GUARD_LIGHT})`,
    opacity: "0",
  });
  // The left side of the ring is turned to where the action comes from.
  const facing = `translate(-50%, -50%) rotate(${String(Math.atan2(-uy, -ux) + Math.PI)}rad)`;
  stage.show(
    shield,
    [
      { transform: `${facing} scale(0.7)`, opacity: 0 },
      { transform: `${facing} scale(1)`, opacity: 1, offset: 0.3 },
      { transform: `${facing} scale(1.06)`, opacity: 0 },
    ],
    { duration: SHIELD_MS, delay: BOLT_MS - 60, easing: "ease-out" },
  );

  const contact = document.createElement("span");
  contact.dataset["contact"] = "";
  Object.assign(contact.style, {
    position: "absolute",
    left: `${String(hit.x)}px`,
    top: `${String(hit.y)}px`,
    width: "18px",
    height: "18px",
    borderRadius: "50%",
    background: `radial-gradient(circle, var(--paper) 25%, ${GUARD_LIGHT} 55%, transparent 72%)`,
    opacity: "0",
  });
  stage.show(
    contact,
    [
      { transform: "translate(-50%, -50%) scale(0.3)", opacity: 1 },
      { transform: "translate(-50%, -50%) scale(2.4)", opacity: 0 },
    ],
    { duration: 220, delay: BOLT_MS, easing: "ease-out" },
  );
  stage.later(BOLT_MS, () => {
    stage.sparks(hit.x, hit.y, GUARD_LIGHT, 12);
  });

  // Thrown back, a little off the way it came.
  const [bx, by] = [-ux * 0.94 + uy * 0.34, -uy * 0.94 - ux * 0.34];
  const back = streak(34, GUARD_LIGHT);
  back.dataset["bolt"] = "back";
  shot(
    back,
    hit,
    { x: hit.x + bx * 130, y: hit.y + by * 130 },
    { ms: 160, delay: BOLT_MS, fades: true },
    stage,
  );
}

export const SETPIECES: Cast = {
  module_stolen: ({ thief, victim, card }, stage) => {
    const from = stage.boxOf(seatKey(victim));
    // Where the Module now lies, if the thief's Base is the one shown.
    const to = stage.boxOf(cardKey(card.instance)) ?? stage.boxOf(seatKey(thief));
    if (from === null || to === null) return;
    flash(victim, HARM, 0, stage);
    stamp(from, "Stolen", HARM, 0, stage);
    const stolen = picture(card.cardId, 72);
    stolen.dataset["stolen"] = card.instance;
    thrown(
      stolen,
      middle(from),
      middle(to),
      // Whole for most of its way: it is the card that was taken, not a ghost of it.
      { ms: STEAL_MS, delay: 120, sizes: [0.7, 1.25, 0.9], spin: 14, fades: "late" },
      stage,
    );
    flash(thief, GAIN, STEAL_MS, stage);
  },

  // The coins fly in credits.ts: here is what makes a theft of a payment.
  credits_stolen: ({ victim }, stage) => {
    const from = stage.boxOf(seatKey(victim));
    if (from === null) return;
    flash(victim, HARM, 0, stage);
    stamp(from, "Robbed", HARM, 0, stage);
  },

  action_blocked: ({ seat, card }, stage) => {
    const actor = stage.boxOf(seatKey(seat));
    if (actor === null) return;
    // The Influence in the Supply that stopped it stands out.
    stage.pulse(
      cardKey(card.instance),
      [
        { transform: "scale(1)", filter: "none" },
        { transform: "scale(1.12)", filter: `drop-shadow(0 0 12px ${GUARD})`, offset: 0.3 },
        { transform: "scale(1)", filter: "none" },
      ],
      { duration: 700, delay: BOLT_MS - 80, easing: "ease-out" },
    );
    const guard = stage.boxOf(cardKey(card.instance));
    if (guard !== null) deflect(middle(actor), guard, stage);
    flash(seat, GUARD, BOLT_MS + 120, stage);
    stamp(actor, "Blocked", GUARD, BOLT_MS + 120, stage);
  },

  stations_exchanged: ({ seats: [one, other] }, stage) => {
    const [a, b] = [stage.boxOf(seatKey(one)), stage.boxOf(seatKey(other))];
    if (a === null || b === null) return;
    // Two lights cross: each Station goes to the other player.
    const crossing = { ms: SWAP_MS, sizes: [0.6, 1.3, 0.6], fades: "out" } as const;
    const [there, back] = [orb("var(--action)"), orb("var(--colonist)")];
    there.dataset["swap"] = String(one);
    back.dataset["swap"] = String(other);
    thrown(there, middle(a), middle(b), crossing, stage);
    thrown(back, middle(b), middle(a), crossing, stage);
    flash(one, "var(--action)", SWAP_MS - 150, stage);
    flash(other, "var(--action)", SWAP_MS - 150, stage);
    stamp(a, "Exchanged", "var(--action)", SWAP_MS - 150, stage);
    stamp(b, "Exchanged", "var(--action)", SWAP_MS - 150, stage);
  },

  hand_seen: ({ looker, opponent }, stage) => {
    const [from, to] = [stage.boxOf(seatKey(looker)), stage.boxOf(seatKey(opponent))];
    if (to === null) return;
    if (from !== null) {
      const glance = orb("var(--paper)");
      glance.dataset["glance"] = String(looker);
      thrown(
        glance,
        middle(from),
        middle(to),
        { ms: 420, sizes: [0.5, 1, 0.8], fades: "out" },
        stage,
      );
    }
    flash(opponent, "var(--paper)", 380, stage);
    stamp(to, "Hand seen", "var(--paper)", 380, stage);
  },
};
