// One decision of each of the 14 kinds, asked of seat 0 in the late game of the mockups
// (docs/current/architecture.md, Decisions). Ids, cards and labels follow the engine's
// formats; the stand-in server takes any answer, and the tests check what was sent.

import { cardName } from "../../src/client/cards.ts";
import type { GameView } from "../../src/protocol/messages.ts";
import type { Moment } from "./games.ts";

type Asked = Extract<NonNullable<GameView["pending"]>, { options: unknown }>;
type Option = Asked["options"][number];

/** The moment with `options` of `kind` asked of you as decision `id`. */
export function asking(
  { view, events }: Moment,
  kind: string,
  options: readonly Option[],
  id = "d900",
): Moment {
  return {
    view: {
      ...view,
      turn: { ...view.turn, seat: 0 },
      pending: { id, seat: 0, kind, options: [...options] },
    },
    events,
  };
}

const name = (view: GameView, instance: string) => {
  const card = [...view.hand, ...view.supply, ...view.players.flatMap((p) => p.base.modules)].find(
    (candidate) => candidate.instance === instance,
  );
  return card === undefined ? instance : cardName(card.cardId);
};

/** The hand with an Agent of Supply put in front, so an Agent can be played. */
function withAgent({ view, events }: Moment): Moment {
  const agent = view.supply.find((card) => card.cardId.startsWith("agt-"));
  if (agent === undefined) throw new Error("no Agent in the Supply");
  return { view: { ...view, hand: [{ ...agent, instance: "h-agent" }, ...view.hand] }, events };
}

/** How each kind is answered by taps: the option the test sends, and the decision for each kind. */
export interface Asking {
  readonly kind: string;
  readonly moment: Moment;
  /** The option the test chooses, and its label. */
  readonly option: string;
  readonly label: string;
}

export function everyKind(late: Moment): readonly Asking[] {
  const { view } = late;
  const [first, second] = view.hand;
  const supply = view.supply;
  const agentMoment = withAgent(late);
  const agentCard = agentMoment.view.hand[0];
  const steal = view.players
    .slice(1)
    .flatMap(({ seat, base }) =>
      base.modules.map((module) => ({
        id: module.instance,
        label: `Steal ${name(view, module.instance)} at ${String(module.x)},${String(module.y)} from Player ${String(seat + 1)}`,
        card: module.instance,
        target: seat,
      })),
    )
    .slice(0, 4);
  const players = [1, 2, 3].map((seat) => ({
    id: String(seat),
    label: `Steal from Player ${String(seat + 1)}`,
    target: seat,
  }));
  const telescope = view.hand.find((card) => card.cardId === "mod-j-lagg-telescope");
  if (telescope === undefined) throw new Error("no Telescope in the hand");
  const build = [
    { id: "skip", label: "Do not Build" },
    // Three of the places the engine offers the Telescope on this Base.
    ...[
      [-3, -3, 0],
      [-4, -2, 3],
      [-3, -2, 1],
    ].map(([x, y, q]) => ({
      id: `${telescope.instance}:${String(x)},${String(y)},${String(q)}`,
      label: `Build J. Lagg Telescope at ${String(x)},${String(y)} ${["upright", "turned right", "upside down", "turned left"][q]}, pay 0`,
      card: telescope.instance,
      x,
      y,
      q,
      price: 0,
      orbs: ["red"],
    })),
  ];
  const all: [string, Moment, number][] = [
    ["main_action", late, 1],
    [
      "agent",
      asking(agentMoment, "agent", [
        {
          id: agentCard.instance,
          label: `Play ${name(agentMoment.view, agentCard.instance)}, pay 0`,
          card: agentCard.instance,
          price: 0,
        },
        { id: "go_on", label: "Go on to the Main Action" },
      ]),
      0,
    ],
    [
      "draft",
      asking(
        late,
        "draft",
        supply.map((card) => ({
          id: card.instance,
          label: `Draft ${name(view, card.instance)}`,
          card: card.instance,
        })),
      ),
      1,
    ],
    [
      "discard",
      asking(
        late,
        "discard",
        view.hand.map((card) => ({
          id: card.instance,
          label: `Discard ${name(view, card.instance)}`,
          card: card.instance,
        })),
      ),
      2,
    ],
    [
      "resell",
      asking(
        late,
        "resell",
        supply.slice(0, 3).map((card) => ({
          id: card.instance,
          label: `Resell ${name(view, card.instance)}`,
          card: card.instance,
        })),
      ),
      2,
    ],
    ["build", asking(late, "build", build), 2],
    [
      "choose_one",
      asking(late, "choose_one", [
        { id: "0", label: "Draft", card: "c40" },
        { id: "1", label: "Build", card: "c40" },
      ]),
      1,
    ],
    [
      "defer",
      asking(late, "defer", [
        { id: "now", label: "Resolve the text of Oort Dome now", card: "c53" },
        { id: "later", label: "Resolve the text of Oort Dome after the current card", card: "c53" },
      ]),
      1,
    ],
    [
      "defence",
      asking(late, "defence", [
        { id: "decline", label: "Do not defend", action: { key: "flip" }, actor: 1 },
        {
          id: second.instance,
          label: `Discard ${name(view, second.instance)} to defend`,
          card: second.instance,
          action: { key: "flip" },
          actor: 1,
        },
      ]),
      1,
    ],
    [
      "order",
      asking(late, "order", [
        { id: "0", label: `Resolve ${name(view, first.instance)} next`, card: first.instance },
        { id: "1", label: `Resolve ${name(view, second.instance)} next`, card: second.instance },
      ]),
      1,
    ],
    ["target", asking(late, "target", players), 2],
    [
      "flip",
      asking(late, "flip", [
        { id: "2", label: "Flip Player 2's Station", seats: [1] },
        { id: "4", label: "Flip Player 3's Station", seats: [2] },
        { id: "6", label: "Flip Player 2's Station, Player 3's Station", seats: [1, 2] },
      ]),
      2,
    ],
    ["steal_module", asking(late, "steal_module", steal), 0],
    [
      "exchange_station",
      asking(
        late,
        "exchange_station",
        [1, 2, 3].map((seat) => ({
          id: String(seat),
          label: `Exchange with Player ${String(seat + 1)}'s Station`,
          target: seat,
        })),
      ),
      0,
    ],
  ];
  return all.map(([kind, moment, at]) => {
    const pending = moment.view.pending;
    if (pending === null || !("options" in pending)) throw new Error(`${kind} asks nothing`);
    const option = pending.options[at];
    return { kind, moment, option: option.id, label: option.label };
  });
}
