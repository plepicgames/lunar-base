// Games whose Supply or Base is harder to draw than those of a played game: nine cards in Supply
// and more, with prices, and a Base that is wide and low.

import type { Page } from "@playwright/test";
import type { GameView } from "../../src/protocol/messages.ts";
import { cardName } from "../../src/client/cards.ts";
import { asking } from "./decisions.ts";
import type { Moment } from "./games.ts";

/** Two Influences whose rules hold while they lie in Supply, then Modules and Agents. */
const NINE = [
  "ks-inf-welfare",
  "ks-inf-moonstone-cops",
  "mod-depot",
  "agt-investor",
  "mod-smart-spaceship",
  "agt-spybot-py",
  "mod-oort-dome",
  "agt-double-agent",
  "mod-bacon-printer",
];

/** A Draft from the nine cards of a deal for six players, and `more` that earlier turns left. */
export function nineInSupply({ view, events }: Moment, more = 0): Moment {
  const ids = [...NINE, ...NINE.slice(2, 2 + more)];
  const supply = ids.map((cardId, at) => ({ instance: `n${String(at)}`, cardId }));
  const players = view.players.map((player) =>
    player.seat === 0 ? { ...player, credits: 14 } : player,
  );
  return asking(
    { view: { ...view, players, supply }, events },
    "draft",
    supply.map(({ instance, cardId }) => {
      const priced = cardId.includes("inf-");
      const pay = priced ? ", pay 3" : "";
      return {
        id: instance,
        card: instance,
        label: `Draft ${cardName(cardId)}${pay}`,
        ...(priced ? { price: 3 } : {}),
      };
    }),
  );
}

type Module = GameView["players"][number]["base"]["modules"][number];

/** Your Base nine cells wide and three high: eight Modules beside the Station and one under it. */
export function wideBase({ view, events }: Moment): Moment {
  const ids = ["mod-depot", "mod-smart-spaceship", "mod-oort-dome", "mod-bacon-printer"];
  const row = [-4, -3, -2, -1, 1, 2, 3, 4].map((x, at): Module => ({
    instance: `w${String(at)}`,
    cardId: ids[at % ids.length],
    x,
    y: 0,
    q: 0,
  }));
  const under: Module = { instance: "w8", cardId: "mod-depot", x: 0, y: 2, q: 1 };
  const players = view.players.map((player) =>
    player.seat === 0 ? { ...player, base: { ...player.base, modules: [...row, under] } } : player,
  );
  return { view: { ...view, players }, events };
}

/** The cards drawn in the Base region, and how many reach past an edge of what shows of the Base. */
export const baseCards = (page: Page) =>
  page.evaluate(() => {
    const base = document.querySelector('section[aria-label="Base"]');
    const area = base?.querySelector('[data-testid="base-viewport"]');
    if (base === null || area == null) throw new Error("no Base");
    let { top, bottom, left, right } = area.getBoundingClientRect();
    for (let parent = area.parentElement; parent; parent = parent.parentElement) {
      const { overflowX, overflowY, display } = getComputedStyle(parent);
      if (display === "contents" || (overflowX === "visible" && overflowY === "visible")) continue;
      const clip = parent.getBoundingClientRect();
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
      left = Math.max(left, clip.left);
      right = Math.min(right, clip.right);
    }
    const cards = [...base.querySelectorAll('[data-testid="base-card"]')];
    const cut = cards.filter((card) => {
      const box = card.getBoundingClientRect();
      return (
        box.top < top - 1 || box.bottom > bottom + 1 || box.left < left - 1 || box.right > right + 1
      );
    });
    return { cards: cards.length, cut: cut.length };
  });

/** How many cards of the fitted Base reach past an edge of what shows of it. */
export const baseCut = async (page: Page) => (await baseCards(page)).cut;

/** Ten Modules that can be Built, each at the places of the first, for 12 Credits. */
export function tenModules({ view, events }: Moment): Moment {
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("no Build");
  const first = pending.options.find(({ card }) => typeof card === "string")?.card;
  const places = pending.options.filter(({ card }) => card === first);
  const hand = Array.from({ length: 10 }, (_, at) => ({
    instance: `b${String(at)}`,
    cardId: ["mod-depot", "mod-bacon-printer", "mod-oort-dome"][at % 3],
  }));
  const options = hand.flatMap(({ instance }) =>
    places.map((place, at) => ({
      ...place,
      id: `${instance}:${String(at)}`,
      card: instance,
      price: 12,
    })),
  );
  return {
    view: { ...view, hand, pending: { ...pending, id: `${pending.id}-ten`, options } },
    events,
  };
}
