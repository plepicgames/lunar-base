// Credits that change hands (architecture, Moments). Coins fly from where the
// credits came from to where they went, the number comes up with its sign at
// the credits of each player it belongs to, and the credits pulse. The counters
// themselves show the new total at once.

import { creditsKey, pileKey, type Box } from "./anchors.ts";
import type { Cast, Stage, TableEvent } from "./stage.ts";

export const FLOAT_MS = 900;
export const COIN_MS = 520;
/** The time between two coins of one payment. */
const COIN_STEP_MS = 55;
/** More credits than this fly as this many coins: the number says how many they are. */
const MOST_COINS = 6;
/** How far from the credits a coin of the bank comes in or goes out, in pixels. */
const BANK_WAY = 90;
/** The room between the credits and the number of their change. */
const FLOAT_GAP = 10;

export interface CreditChange {
  readonly seat: number;
  readonly delta: number;
}

/** Where credits come from or go to. The bank has no place on the table. */
export type Place =
  | { readonly at: "seat"; readonly seat: number }
  | { readonly at: "discard" }
  | { readonly at: "bank" };

export interface Payment {
  readonly from: Place;
  readonly to: Place;
  readonly amount: number;
}

const bank: Place = { at: "bank" };
const seatOf = (seat: number): Place => ({ at: "seat", seat });

/** A change of one player's credits against the bank. */
const withBank = ({ seat, delta }: CreditChange): Payment =>
  delta < 0
    ? { from: seatOf(seat), to: bank, amount: -delta }
    : { from: bank, to: seatOf(seat), amount: delta };

/** Who paid whom in `event`. A payment of nothing is left out. */
export function payments(event: TableEvent): readonly Payment[] {
  const all = (): readonly Payment[] => {
    switch (event.type) {
      case "credits_changed":
        return [withBank(event)];
      case "credits_lost":
        return event.losses.map(withBank);
      case "shuttles_arrived":
        return event.gains.map(withBank);
      case "credits_stolen":
        return [{ from: seatOf(event.victim), to: seatOf(event.thief), amount: event.amount }];
      case "card_resold":
        return [{ from: { at: "discard" }, to: seatOf(event.seat), amount: event.credits }];
      default:
        return [];
    }
  };
  return all().filter(({ amount }) => amount !== 0);
}

/** What `event` did to each player's credits. */
export function creditChanges(event: TableEvent): readonly CreditChange[] {
  return payments(event).flatMap(({ from, to, amount }) => [
    ...(from.at === "seat" ? [{ seat: from.seat, delta: -amount }] : []),
    ...(to.at === "seat" ? [{ seat: to.seat, delta: amount }] : []),
  ]);
}

/** "+2" or "−3": the sign is said, not only coloured. */
export const signed = (delta: number) => `${delta < 0 ? "−" : "+"}${String(Math.abs(delta))}`;

interface Point {
  readonly x: number;
  readonly y: number;
}

const middle = ({ left, top, width, height }: Box): Point => ({
  x: left + width / 2,
  y: top + height / 2,
});

function pointOf(place: Place, stage: Stage): Point | null {
  if (place.at === "bank") return null;
  const box = stage.boxOf(place.at === "seat" ? creditsKey(place.seat) : pileKey("discard"));
  return box === null ? null : middle(box);
}

/** The number of a change, clear of the total it changed: over the credits for a gain, under them for a loss. */
function float({ seat, delta }: CreditChange, delay: number, stage: Stage): void {
  const box = stage.boxOf(creditsKey(seat));
  if (box === null) return;
  const at = {
    x: box.left + box.width / 2,
    y: delta < 0 ? box.top + box.height + FLOAT_GAP : box.top - FLOAT_GAP,
  };
  const number = document.createElement("span");
  number.dataset["creditFloat"] = String(seat);
  number.textContent = signed(delta);
  Object.assign(number.style, {
    position: "absolute",
    left: `${String(at.x)}px`,
    top: `${String(at.y)}px`,
    padding: "0.1em 0.45em",
    borderRadius: "999px",
    background: "var(--space-900)",
    color: delta < 0 ? "var(--paper)" : "var(--credit)",
    border: `2px solid ${delta < 0 ? "var(--achievement)" : "var(--credit)"}`,
    font: "700 1.5rem/1.2 inherit",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    willChange: "transform, opacity",
    opacity: "0",
  });
  // A gain rises, a loss falls.
  const way = delta < 0 ? 22 : -22;
  const centred = "translate(-50%, -50%)";
  stage.show(
    number,
    [
      { transform: `${centred} scale(0.6)`, opacity: 0 },
      { transform: `${centred} scale(1.15)`, opacity: 1, offset: 0.18 },
      { transform: `${centred} translateY(${String(way * 0.6)}px)`, opacity: 1, offset: 0.7 },
      { transform: `${centred} translateY(${String(way)}px)`, opacity: 0 },
    ],
    { duration: FLOAT_MS, delay, easing: "ease-out" },
  );
}

function coin(
  from: Point,
  to: Point,
  delay: number,
  fades: "in" | "out" | null,
  stage: Stage,
): void {
  const one = document.createElement("span");
  one.dataset["coin"] = "";
  Object.assign(one.style, {
    position: "absolute",
    left: `${String(from.x - 8)}px`,
    top: `${String(from.y - 8)}px`,
    width: "16px",
    height: "16px",
    boxSizing: "border-box",
    borderRadius: "50%",
    border: "2px solid color-mix(in srgb, var(--credit) 60%, black)",
    background: "radial-gradient(circle at 35% 30%, #fff3c4, var(--credit) 55%)",
    boxShadow: "0 0 6px var(--credit)",
    willChange: "transform, opacity",
    opacity: "0",
  });
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  // The way bends: a coin is thrown, not pushed.
  const bend = Math.min(60, Math.hypot(dx, dy) / 4);
  stage.show(
    one,
    [
      { transform: "translate(0, 0) scale(0.6)", opacity: fades === "in" ? 0 : 1 },
      {
        transform: `translate(${String(dx / 2)}px, ${String(dy / 2 - bend)}px) scale(1.15)`,
        opacity: 1,
      },
      {
        transform: `translate(${String(dx)}px, ${String(dy)}px) scale(0.8)`,
        opacity: fades === "out" ? 0 : 1,
      },
    ],
    { duration: COIN_MS, delay, easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
  );
}

/** The credits of a player swell for a moment as coins arrive or leave. */
function pulse(seat: number, delay: number, stage: Stage): void {
  stage.pulse(
    creditsKey(seat),
    [
      { transform: "scale(1)", filter: "none" },
      { transform: "scale(1.18)", filter: "drop-shadow(0 0 8px var(--credit))" },
      { transform: "scale(1)", filter: "none" },
    ],
    { duration: 380, delay, easing: "ease-out" },
  );
}

function pay({ from, to, amount }: Payment, stage: Stage): void {
  const [start, end] = [pointOf(from, stage), pointOf(to, stage)];
  // Coins of the bank come in from over the credits and go out under them.
  const source = start ?? (end === null ? null : { x: end.x, y: end.y - BANK_WAY });
  const target = end ?? (start === null ? null : { x: start.x, y: start.y + BANK_WAY });
  if (source === null || target === null) return;
  const coins = Math.min(amount, MOST_COINS);
  for (let one = 0; one < coins; one += 1) {
    const fades = start === null ? "in" : end === null ? "out" : null;
    coin(source, target, one * COIN_STEP_MS, fades, stage);
  }
  const arrival = (coins - 1) * COIN_STEP_MS + COIN_MS;
  if (from.at === "seat" && start !== null) {
    float({ seat: from.seat, delta: -amount }, 0, stage);
    pulse(from.seat, 0, stage);
  }
  if (to.at === "seat" && end !== null) {
    // The number of a gain comes up when its coins are there.
    float({ seat: to.seat, delta: amount }, arrival - 120, stage);
    pulse(to.seat, arrival - 120, stage);
    const landed = end;
    stage.later(arrival - 60, () => {
      stage.sparks(landed.x, landed.y, "#fcb61f", 8 + coins * 2);
    });
  }
}

const paid = (event: TableEvent, stage: Stage) => {
  for (const payment of payments(event)) pay(payment, stage);
};

/** The moments of credits. */
export const CREDITS: Cast = {
  credits_changed: paid,
  credits_lost: paid,
  shuttles_arrived: paid,
  credits_stolen: paid,
  card_resold: paid,
};
