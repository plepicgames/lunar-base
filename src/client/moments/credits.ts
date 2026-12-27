// Credits that change hands (architecture, Moments): the number rises from the
// counters of the player it belongs to, with its sign, and fades. The counters
// themselves show the new total at once.

import { creditsKey } from "./anchors.ts";
import type { Cast, Stage, TableEvent } from "./stage.ts";

export const FLOAT_MS = 900;

export interface CreditChange {
  readonly seat: number;
  readonly delta: number;
}

/** What `event` did to each player's credits. Zero is left out. */
export function creditChanges(event: TableEvent): readonly CreditChange[] {
  const changes = (): readonly CreditChange[] => {
    switch (event.type) {
      case "credits_changed":
        return [{ seat: event.seat, delta: event.delta }];
      case "credits_lost":
        return event.losses;
      case "shuttles_arrived":
        return event.gains;
      case "credits_stolen":
        return [
          { seat: event.thief, delta: event.amount },
          { seat: event.victim, delta: -event.amount },
        ];
      case "card_resold":
        return [{ seat: event.seat, delta: event.credits }];
      default:
        return [];
    }
  };
  return changes()
    .filter(({ delta }) => delta !== 0)
    .map(({ seat, delta }) => ({ seat, delta }));
}

/** "+2" or "−3": the sign is said, not only coloured. */
export const signed = (delta: number) => `${delta < 0 ? "−" : "+"}${String(Math.abs(delta))}`;

function float({ seat, delta }: CreditChange, stage: Stage): void {
  const box = stage.boxOf(creditsKey(seat));
  if (box === null) return;
  const number = document.createElement("span");
  number.dataset["creditFloat"] = String(seat);
  number.textContent = signed(delta);
  Object.assign(number.style, {
    position: "absolute",
    left: `${String(box.left + box.width / 2)}px`,
    top: `${String(box.top + box.height / 2)}px`,
    padding: "0.1em 0.45em",
    borderRadius: "999px",
    background: "var(--space-900)",
    color: delta < 0 ? "var(--paper)" : "var(--credit)",
    border: `2px solid ${delta < 0 ? "var(--achievement)" : "var(--credit)"}`,
    font: "700 1.5rem/1.2 inherit",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    willChange: "transform, opacity",
  });
  // A gain rises, a loss falls.
  const way = delta < 0 ? 28 : -28;
  stage.show(
    number,
    [
      { transform: "translate(-50%, -50%) scale(0.6)", opacity: 0 },
      { transform: "translate(-50%, -50%) scale(1.15)", opacity: 1, offset: 0.18 },
      {
        transform: `translate(-50%, calc(-50% + ${String(way * 0.6)}px)) scale(1)`,
        opacity: 1,
        offset: 0.7,
      },
      { transform: `translate(-50%, calc(-50% + ${String(way)}px)) scale(1)`, opacity: 0 },
    ],
    { duration: FLOAT_MS, easing: "ease-out", fill: "forwards" },
  );
}

const floats = (event: TableEvent, stage: Stage) => {
  for (const change of creditChanges(event)) float(change, stage);
};

/** The moments of credits. */
export const CREDITS: Cast = {
  credits_changed: floats,
  credits_lost: floats,
  shuttles_arrived: floats,
  credits_stolen: floats,
  card_resold: floats,
};
