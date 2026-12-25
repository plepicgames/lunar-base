// Games whose Supply or Base is harder to draw than those of a played game: nine cards in Supply
// and more, with prices, and a Base that is wide and low.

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
