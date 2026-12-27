// The decisions of row P5 of docs/working/mobile-take2/plan.md at their widest: the longest
// labels the engine gives, six players, six Stations, Modules to steal on two Bases, and a hand
// you looked at. The labels, ids and fields are the engine's.

import type { ViewEvent } from "../../src/engine/index.ts";
import { cardName } from "../../src/client/cards.ts";
import { asking } from "./decisions.ts";
import { waitingOn, type Moment } from "./games.ts";

const withPlay = ({ view, events }: Moment, cardId: string): Moment => ({
  view: { ...view, play: [{ instance: "p1", cardId }] },
  events,
});

/** Solicitor: three boxes, one of them the longest label of its kind. */
export const chooseOne = (moment: Moment): Moment =>
  asking(
    withPlay(moment, "agt-solicitor"),
    "choose_one",
    ["Flip a Station", "Steal Module: Asteroid Grinder", "Steal Module: Inflatable Habitat"].map(
      (label, at) => ({ id: String(at), label, card: "p1" }),
    ),
    "d910",
  );

/** Defer a Module of your Base with a long name. */
export const defer = ({ view, events }: Moment): Moment => {
  const [first, ...rest] = view.players[0].base.modules;
  const built = { ...first, cardId: "mod-experimental-borehole" };
  const [you, ...others] = view.players;
  const players = [{ ...you, base: { ...you.base, modules: [built, ...rest] } }, ...others];
  return asking(
    { view: { ...view, players }, events },
    "defer",
    [
      ["now", "now"],
      ["later", "after the current card"],
    ].map(([id, when]) => ({
      id,
      label: `Resolve the text of Experimental Borehole ${when}`,
      card: built.instance,
    })),
    "d911",
  );
};

/** Bea's Double Agent reaches you, who hold two Influences, and `more`. */
export function defence(moment: Moment, more: readonly string[] = []): Moment {
  const ids = ["inf-space-cowboy-capitalism", "inf-lunar-alliance", ...more];
  const { view, events } = withPlay(moment, "agt-double-agent");
  const influences = ids.map((cardId, at) => ({ instance: `i${String(at)}`, cardId }));
  const action = { op: "flip", who: "neighbours_of_target" };
  return asking(
    { view: { ...view, hand: [...influences, ...view.hand.slice(2)] }, events },
    "defence",
    [
      { id: "decline", label: "Do not defend", action, actor: 1 },
      ...influences.map(({ instance, cardId }) => ({
        id: instance,
        label: `Discard ${cardName(cardId)} to defend`,
        card: instance,
        action,
        actor: 1,
      })),
    ],
    "d912",
  );
}

/** Two Influences that act together, for seat `actor`. */
export function order(
  moment: Moment,
  ids: readonly string[] = ["inf-space-cowboy-capitalism", "inf-runaway-bureaucracy"],
  actor = 0,
): Moment {
  const { view, events } = moment;
  const cards = ids.map((cardId, at) => ({
    instance: `o${String(at)}`,
    cardId,
  }));
  return asking(
    { view: { ...view, supply: [...cards, ...view.supply.slice(2)] }, events },
    "order",
    cards.map(({ instance, cardId }, at) => ({
      id: String(at),
      label: `Resolve ${cardName(cardId)} next`,
      card: instance,
      actor,
    })),
    `d913-${ids.join()}${actor === 0 ? "" : `-by-${String(actor)}`}`,
  );
}

const station = (seat: number) => `Player ${String(seat + 1)}'s Station`;

/** Double Agent's target: every player, each with the longest label of its kind. */
export function target(moment: Moment): Moment {
  const count = moment.view.players.length;
  return asking(
    withPlay(moment, "agt-double-agent"),
    "target",
    moment.view.players.map((_, seat) => {
      const seats = [(seat + count - 1) % count, (seat + 1) % count].sort((a, b) => a - b);
      return {
        id: String(seat),
        label: `Target Player ${String(seat + 1)}: Flip ${seats.map(station).join(", ")}`,
        target: seat,
        seats,
      };
    }),
    `d914-${String(count)}`,
  );
}

/** What the engine offers for a Flip of `size` of `count` Stations, or of any number of them. */
export const flipOptions = (count: number, size: 1 | 2 | "any") =>
  Array.from({ length: 2 ** count }, (_, mask) => {
    const seats = Array.from({ length: count }, (_seat, seat) => seat).filter(
      (seat) => (mask & (1 << seat)) !== 0,
    );
    const label = seats.length === 0 ? "Flip no Stations" : `Flip ${seats.map(station).join(", ")}`;
    return { id: String(mask), label, seats };
  }).filter(({ seats }) => size === "any" || seats.length === size);

/** Flip `size` Stations, or any number of them, none included. */
export function flip(moment: Moment, size: 1 | 2 | "any"): Moment {
  const count = moment.view.players.length;
  return asking(moment, "flip", flipOptions(count, size), `d915-${String(count)}-${String(size)}`);
}

/** Kafka's holder exchanges Stations with any other player. */
export const exchange = (moment: Moment): Moment =>
  asking(
    moment,
    "exchange_station",
    moment.view.players.slice(1).map(({ seat }) => ({
      id: String(seat),
      label: `Exchange with ${station(seat)}`,
      target: seat,
    })),
    "d916",
  );

/** Modules to steal on Cy's Base and on Dee's, none on Bea's. */
export function steal(moment: Moment): Moment {
  const options = [2, 3].flatMap((seat) =>
    moment.view.players[seat].base.modules.slice(0, 2).map(({ instance, cardId, x, y }) => ({
      id: instance,
      label: `Steal ${cardName(cardId)} at ${String(x)},${String(y)} from Player ${String(seat + 1)}`,
      card: instance,
      target: seat,
    })),
  );
  return asking(moment, "steal_module", options, "d917");
}

/** Spybot.py: you looked at Bea's hand of `size` cards, and choose what follows. */
export function look(moment: Moment, size = 3): Moment {
  const cards = [...moment.view.supply, ...moment.view.discard]
    .slice(0, size)
    .map(({ cardId }, at) => ({ instance: `b${String(at)}`, cardId }));
  const { view, events } = asking(
    withPlay(moment, "agt-spybot-py"),
    "choose_one",
    [
      { id: "0", label: "Draw", card: "p1" },
      { id: "1", label: "That opponent Discards", card: "p1" },
    ],
    "d918",
  );
  const seen: ViewEvent = {
    type: "hand_seen",
    looker: 0,
    opponent: 1,
    cards,
    text: `Player 1 looked at Player 2's hand: ${cards.map(({ cardId }) => cardName(cardId)).join(", ")}.`,
  };
  return { view, events: [...events, seen] };
}

/** A Build of the median size: three Modules of the hand at four places each, and Do not Build. */
export function richBuild(moment: Moment): Moment {
  const places = [
    [1, -1, 0],
    [1, -1, 1],
    [-3, 0, 0],
    [3, 1, 2],
  ];
  const turns = ["upright", "turned right", "upside down", "turned left"];
  const modules = moment.view.hand.filter((card) => card.cardId.startsWith("mod-"));
  const options = modules.flatMap((card) =>
    places.map(([x, y, q]) => ({
      id: `${card.instance}:${String(x)},${String(y)},${String(q)}`,
      label: `Build ${cardName(card.cardId)} at ${String(x)},${String(y)} ${turns[q]}, pay 1`,
      card: card.instance,
    })),
  );
  return asking(moment, "build", [{ id: "skip", label: "Do not Build" }, ...options], "d902");
}

/** An event that names `cards`, in the engine's words. */
export const naming = (seat: number, does: string, ...cardIds: string[]): ViewEvent => ({
  type: "influences_revealed",
  seat,
  cards: cardIds.map((cardId, at) => ({ instance: `n${String(at)}`, cardId })),
  text: `Player ${String(seat + 1)} ${does} ${cardIds.map((id) => cardName(id)).join(", ")}.`,
});

/** `moment` before its last `count` events, and the update that brings them while Bea decides. */
export function lately({ view, events }: Moment, count: number): readonly [Moment, Moment] {
  const cut = events.length - count;
  const next = waitingOn({ view, events: events.slice(cut) }, 1);
  return [{ view, events: events.slice(0, cut) }, next];
}

/** The update after a choice of yours: what you did, a turn of Bea's, and your next turn. */
export function sinceChoice({ view }: Moment, id = "d930"): Moment {
  if (view.pending === null) throw new Error("no decision");
  const number = view.turn.number + 1;
  const turn = (seat: number, at: number): ViewEvent => ({
    type: "turn_started",
    seat,
    turn: number + at,
    text: `Player ${String(seat + 1)} started turn ${String(number + at)}.`,
  });
  return {
    view: { ...view, turn: { ...view.turn, number: number + 1 }, pending: { ...view.pending, id } },
    events: [
      naming(0, "drafted", "mod-oort-dome"),
      turn(1, 0),
      naming(1, "drafted", "mod-underground-headquarters"),
      turn(0, 1),
    ],
  };
}
