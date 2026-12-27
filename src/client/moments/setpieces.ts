// What one player does to another (architecture, Moments): a Module is stolen,
// credits are stolen, an action is blocked, Stations are exchanged, a hand is
// looked at. Each shows who did it to whom, and a stamp says it in a word, so
// that colour is never the only sign.

import { assetUrl } from "../base.ts";
import { cardKey, seatKey, type Box } from "./anchors.ts";
import type { Cast, Stage } from "./stage.ts";
import { middle, thrown } from "./throw.ts";

export const STEAL_MS = 700;
export const STAMP_MS = 1100;
const SWAP_MS = 760;

const HARM = "var(--achievement)";
const GAIN = "var(--credit)";
const GUARD = "var(--influence)";

/** A word that is stamped on a part of the table and fades. */
function stamp(box: Box, word: string, colour: string, delay: number, stage: Stage): void {
  const mark = document.createElement("span");
  mark.dataset["stamp"] = word;
  mark.textContent = word;
  const at = middle(box);
  Object.assign(mark.style, {
    position: "absolute",
    left: `${String(at.x)}px`,
    top: `${String(at.y)}px`,
    padding: "0.15em 0.6em",
    border: `3px solid ${colour}`,
    borderRadius: "0.35em",
    background: "var(--space-900)",
    color: "var(--paper)",
    font: "800 1.25rem/1.2 inherit",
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
function flash(seat: number, colour: string, delay: number, stage: Stage): void {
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
      { ms: STEAL_MS, delay: 120, sizes: [0.7, 1.25, 0.9], spin: 14, fades: "out" },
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
    // The Influence in the Supply that stopped it stands out, and the action bounces off.
    stage.pulse(
      cardKey(card.instance),
      [
        { transform: "scale(1)", filter: "none" },
        { transform: "scale(1.12)", filter: `drop-shadow(0 0 12px ${GUARD})`, offset: 0.3 },
        { transform: "scale(1)", filter: "none" },
      ],
      { duration: 700, easing: "ease-out" },
    );
    const guard = stage.boxOf(cardKey(card.instance));
    if (guard !== null) {
      const at = middle(guard);
      stage.sparks(at.x, at.y, "#f4804e", 14);
    }
    flash(seat, GUARD, 120, stage);
    stamp(actor, "Blocked", GUARD, 120, stage);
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
