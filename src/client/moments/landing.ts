// A Module lands in a Base (architecture, Moments): as the card arrives it
// gives and springs back, and a ring in the credit colour opens around its
// place and fades. Where the Base of
// that player is not the one shown, the ring opens around the player's panel.

import { cardKey, seatKey } from "./anchors.ts";
import { FANCY_MS } from "./flight.ts";
import { builtIn } from "../scene/news.ts";
import type { Cast } from "./stage.ts";

export const RING_MS = 420;
/** The card is pressed for 90 ms and is back after 130 ms more. */
export const IMPACT_MS = 220;

export const LANDING: Cast = {
  module_built: (event, stage) => {
    const box = stage.boxOf(cardKey(event.card.instance)) ?? stage.boxOf(seatKey(event.seat));
    if (box === null) return;
    // On the chart behind the table a contour ring spreads from the place.
    builtIn(box);
    const ring = document.createElement("span");
    ring.dataset["landing"] = event.card.instance;
    Object.assign(ring.style, {
      position: "absolute",
      left: `${String(box.left)}px`,
      top: `${String(box.top)}px`,
      width: `${String(box.width)}px`,
      height: `${String(box.height)}px`,
      boxSizing: "border-box",
      border: "3px solid var(--credit)",
      borderRadius: `${String(box.width * 0.06)}px`,
      boxShadow: "0 0 18px var(--credit)",
      opacity: "0",
    });
    stage.show(
      ring,
      [
        { opacity: 0.95, transform: "scale(1)" },
        { opacity: 0, transform: "scale(1.22)" },
      ],
      // The card is in the air until then.
      { duration: RING_MS, delay: FANCY_MS - 80, easing: "ease-out" },
    );
    // The card gives as it touches the table, and springs back. `scale` and not
    // `transform`: a Module that lies turned stays turned.
    stage.pulse(
      cardKey(event.card.instance),
      [{ scale: 1 }, { scale: 0.96, offset: 0.4 }, { scale: 1.015, offset: 0.8 }, { scale: 1 }],
      { duration: IMPACT_MS, delay: FANCY_MS, easing: "ease-out" },
    );
    stage.later(FANCY_MS - 40, () => {
      // From the four corners of the card, as it touches the table.
      for (const x of [box.left, box.left + box.width]) {
        for (const y of [box.top, box.top + box.height]) stage.sparks(x, y, "#fcb61f", 5);
      }
    });
  },
};
