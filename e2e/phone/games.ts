// The fixed games of the phone table's pictures and tests (docs/working/mobile-take2/plan.md).
// Each is a real game of the built-in players, the same each time: a seed names it. The late
// game is the game of the concept's mockups.

import { builtinMaker } from "../../src/bots/builtin/index.ts";
import {
  applyChoice,
  eventFor,
  startGame,
  viewFor,
  type GameConfig,
  type GameState,
  type ViewEvent,
} from "../../src/engine/index.ts";
import { layoutOf } from "../../src/client/table/layout.ts";
import type { ClientMessage, ErrorCode, GameView, LobbyGame } from "../../src/protocol/messages.ts";

export const NAMES = ["Ann", "Bea", "Cy", "Dee", "Eve", "Flo"];

/** One moment of a game as seat 0 sees it, with the events seat 0 was sent. */
export interface Moment {
  readonly view: GameView;
  readonly events: readonly ViewEvent[];
}

type Player = GameView["players"][number];

function named(state: GameState): GameView {
  const seen = viewFor(state, 0);
  const players = seen.players.map((player, seat): Player => ({
    ...player,
    name: NAMES[seat],
    kind: seat === 0 ? "human" : "bot",
    connected: true,
  }));
  return { ...seen, players, result: null };
}

/** Plays a game with the built-in players until `stop` holds for a view of seat 0. */
async function playUntil(
  config: GameConfig,
  seed: string,
  stop: (state: GameState) => boolean,
): Promise<Moment> {
  const makers = Array.from({ length: config.seats }, (_, seat) => builtinMaker(seed, seat));
  const history: ViewEvent[][] = makers.map(() => []);
  let current = startGame(config, seed);
  for (;;) {
    const { state } = current;
    for (const [seat, seen] of history.entries()) {
      const fresh = current.events.flatMap((event) => eventFor(event, seat) ?? []);
      history[seat] = [...seen, ...fresh].slice(-200);
    }
    if (stop(state)) return { view: named(state), events: history[0] };
    const pending = state.pending;
    if (pending === null || state.result !== null)
      throw new Error(`${seed} ended before its moment`);
    // Nobody counters a Main Action here (R10.11): so these stay the games the tests describe.
    const counters = pending.kind === "defence" && pending.options.some(({ source }) => source);
    const option = counters
      ? "decline"
      : await makers[pending.seat].decide(
          {
            view: viewFor(state, pending.seat),
            decision: pending,
            seat: pending.seat,
            events: history[pending.seat],
          },
          AbortSignal.abort(),
        );
    const next = applyChoice(state, { seat: pending.seat, decision: pending.id, option });
    if (!next.ok) throw new Error(`${seed}: ${next.error.code}`);
    current = next;
  }
}

const FOUR: GameConfig = { seats: 4, influences: true, kickstarter: false };
const MOCKUP_SEED = "st-4-10";

const yourMainAction = (state: GameState) =>
  state.pending?.seat === 0 && state.pending.kind === "main_action";

/** Turn 5: every Base has a Module or none. */
export const early = (): Promise<Moment> =>
  playUntil(FOUR, MOCKUP_SEED, (state) => yourMainAction(state) && state.turn.number >= 5);

/** Turn 21, the game of the mockups: your Base has seven Modules, your hand five cards. */
export const late = (): Promise<Moment> =>
  playUntil(
    FOUR,
    MOCKUP_SEED,
    (state) => yourMainAction(state) && viewFor(state, 0).players[0].base.modules.length === 7,
  );

/**
 * The Build that follows the late game's main action, as the engine offers it: three Modules of
 * the hand, thirteen placements, and Do not Build.
 */
export const building = (): Promise<Moment> =>
  playUntil(
    FOUR,
    MOCKUP_SEED,
    (state) =>
      state.pending?.seat === 0 &&
      state.pending.kind === "build" &&
      viewFor(state, 0).players[0].base.modules.length === 7,
  );

/**
 * A Build wider than any measured: the first Module of `moment`'s Build may go upright on a ring
 * of places four cells around your Base, so the places span more than 11x11 cells.
 */
export function widest({ view, events }: Moment): Moment {
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("no Build");
  const card = pending.options.find((option) => typeof option.card === "string")?.card;
  if (typeof card !== "string") throw new Error("no Module to Build");
  const { modules } = view.players[0].base;
  const cells = [{ x: 0, y: 0, q: 0 as const }, ...modules].flatMap((placed) => {
    const box = layoutOf(placed, 1);
    return [
      { x: box.x, y: box.y },
      { x: box.x + box.width - 1, y: box.y + box.height - 1 },
    ];
  });
  const xs = cells.map(({ x }) => x);
  const ys = cells.map(({ y }) => y);
  const [left, right] = [Math.min(...xs) - 4, Math.max(...xs) + 4];
  const [top, bottom] = [Math.min(...ys) - 4, Math.max(...ys) + 3];
  const ring: { x: number; y: number }[] = [];
  for (let x = left; x <= right; x += 1) ring.push({ x, y: top }, { x, y: bottom });
  for (let y = top + 2; y < bottom - 1; y += 2) ring.push({ x: left, y }, { x: right, y });
  const options = ring.map(({ x, y }) => ({
    id: `${card}:${String(x)},${String(y)},0`,
    label: `Build a Module at ${String(x)},${String(y)} upright, pay 0`,
    card,
    x,
    y,
    q: 0,
    price: 0,
    orbs: [],
  }));
  return {
    view: {
      ...view,
      pending: {
        ...pending,
        id: "d903",
        options: [{ id: "skip", label: "Do not Build" }, ...options],
      },
    },
    events,
  };
}

/** `moment`'s Build with the longest status: every placement costs 12 and forms three Orbs. */
export function threeOrbs({ view, events }: Moment): Moment {
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("no Build");
  const options = pending.options.map((option) =>
    typeof option.card === "string"
      ? { ...option, price: 12, orbs: ["yellow", "red", "blue"] }
      : option,
  );
  return { view: { ...view, pending: { ...pending, options } }, events };
}

/** A Base of ten Modules over 6x7 cells, the largest the 60 measured games made. */
async function largestBase(): Promise<Player["base"]> {
  const config = { seats: 3, influences: true, kickstarter: false };
  const { view } = await playUntil(
    config,
    "st-3-9",
    (state) => viewFor(state, 0).players[2].base.modules.length === 10,
  );
  return view.players[2].base;
}

function renamed(base: Player["base"], prefix: string): Player["base"] {
  return {
    ...base,
    station: { ...base.station, instance: `${prefix}${base.station.instance}` },
    modules: base.modules.map((module) => ({ ...module, instance: `${prefix}${module.instance}` })),
  };
}

/**
 * Six players, as mockup 09: the late game with Eve and Flo added, your Base the largest one
 * measured, and ten cards in your hand. Eve decides.
 */
export async function six(): Promise<Moment> {
  const { view, events } = await late();
  const [ann, bea, , dee] = view.players;
  const extra = (from: Player, seat: number, credits: number, colonists: number): Player => ({
    ...from,
    seat,
    name: NAMES[seat],
    credits,
    colonists,
    base: renamed(from.base, `p${String(seat)}-`),
  });
  const players = [
    { ...ann, base: renamed(await largestBase(), "big-"), handSize: 10 },
    ...view.players.slice(1),
    extra(bea, 4, 11, 7),
    extra(dee, 5, 14, 5),
  ];
  const more = [...view.supply, ...view.discard].slice(0, 5);
  const hand = [...view.hand, ...more.map((card) => ({ ...card, instance: `h-${card.instance}` }))];
  return {
    view: {
      ...view,
      players,
      hand,
      config: { ...view.config, seats: 6 },
      turn: { ...view.turn, seat: 4 },
      pending: { seat: 4, kind: "main_action" },
    },
    events,
  };
}

/** The end of a game: one winner shows their four Influences, or several won by what all can see. */
function finish(
  { view, events }: Moment,
  winners: readonly number[],
  scoresOf: (players: readonly Player[]) => number[],
): Moment {
  const cards = ["quarantine", "lunar-alliance", "entropic-cascade", "terran-embargo"].map(
    (name) => ({ instance: `won-${name}`, cardId: `inf-${name}` }),
  );
  const shared = winners.length > 1;
  const met = [{ credits: 21 }, { colonists: 11, credits: 10 }];
  const players = view.players.map((player) => {
    if (!winners.includes(player.seat)) return player;
    // Four Influences win at the end of a player's own turn, out of their hand (R11.4).
    if (!shared) return { ...player, handSize: cards.length };
    return { ...player, ...met[winners.indexOf(player.seat)] };
  });
  const turn = shared
    ? view.turn
    : { ...view.turn, number: view.turn.number + 1, seat: winners[0] };
  const scores = scoresOf(players);
  const result = { reason: "victory" as const, winners: [...winners], scores };
  const last: ViewEvent[] = [
    ...(shared
      ? []
      : [
          {
            type: "turn_started" as const,
            seat: turn.seat,
            turn: turn.number,
            text: `Player ${String(turn.seat + 1)} started turn ${String(turn.number)}.`,
          },
          {
            type: "influences_revealed" as const,
            seat: winners[0],
            cards,
            text: `Player ${String(winners[0] + 1)} revealed 4 Influences: Quarantine, Lunar Alliance, Entropic Cascade, Terran Embargo.`,
          },
        ]),
    {
      type: "game_ended",
      ...result,
      text: `The game ended with ${winners.map((seat) => `Player ${String(seat + 1)}`).join(" and ")} winning.`,
    },
  ];
  return {
    view: { ...view, players, turn, pending: null, result },
    events: [...events, ...last],
  };
}

/**
 * The end of the late game: Bea shows her four Influences and wins, or Bea and Cy share the
 * victory by what everyone can see. The scores are higher than real ones.
 */
export const over = async (shared = false): Promise<Moment> =>
  finish(await late(), shared ? [1, 2] : [1], () => (shared ? [2, 21, 21, 3] : [2, 6, 2, 3]));

/** The same end for any of these games, with real scores: the conditions each player has met. */
export function ended(moment: Moment, shared = false): Moment {
  const { targets, players } = moment.view;
  const winners = shared ? (players.length > 2 ? [1, 2] : [0, 1]) : [1];
  return finish(moment, winners, (all) =>
    all.map(
      (player) =>
        Number(player.credits >= targets.credits) +
        Number(player.colonists >= targets.colonists) +
        Number(player.achievements.length >= targets.achievements) +
        Number(!shared && winners.includes(player.seat)),
    ),
  );
}

/** Every house rule at once (rules, section 15). */
export const ALL_HOUSE_RULES = { twoGoals: true, biggerBase: true, noInfluenceVictory: true };

/** The same moment in a game with every house rule, as the engine's view says them. */
export const withHouseRules = ({ view, events }: Moment): Moment => ({
  view: {
    ...view,
    config: { ...view.config, ...ALL_HOUSE_RULES },
    targets: { credits: 30, colonists: 12, achievements: 6 },
    goalsNeeded: 2,
    influenceVictory: false,
  },
  events,
});

/** Its end: Bea has two of the goals and wins, and Cy has one. */
export function houseRulesOver(moment: Moment): Moment {
  const { view, events } = withHouseRules(moment);
  const players = view.players.map((player) =>
    player.seat === 1
      ? { ...player, credits: 31, colonists: 12 }
      : player.seat === 2
        ? { ...player, credits: 30 }
        : player,
  );
  const over = finish({ view: { ...view, players }, events }, [1], () => [0, 2, 1, 0]);
  // Nobody shows Influences where they do not win.
  return {
    ...over,
    events: over.events.filter(({ type }) => type !== "influences_revealed"),
  };
}

/** The same moment as somebody sees it who only watches. */
export const watched = ({ view, events }: Moment): Moment => ({
  view: { ...view, you: null, hand: [] },
  events,
});

/** The same moment with names of 20 characters, the longest there are. */
export const longNames = ({ view, events }: Moment): Moment => ({
  view: {
    ...view,
    players: view.players.map((player) => ({
      ...player,
      name: `${player.name} `.padEnd(20, "Moonwalker of Tycho"),
    })),
  },
  events,
});

/** The same moment with 20 of the widest letters in a name; `alike` differ in the last one only. */
export const wideNames = ({ view, events }: Moment, alike = false): Moment => ({
  view: {
    ...view,
    players: view.players.map((player) => {
      const own = player.name.charAt(0);
      return { ...player, name: alike ? "W".repeat(19) + own : own + "W".repeat(19) };
    }),
  },
  events,
});

/** The same moment with the first two players alone, and with what the others did left out. */
export const twoPlayers = ({ view, events }: Moment): Moment => ({
  view: { ...view, players: view.players.slice(0, 2), config: { ...view.config, seats: 2 } },
  events: events.filter(({ text }) => !/\bPlayer [3-6]\b/.test(text)),
});

/** The same moment while another player decides. */
export function waitingOn({ view, events }: Moment, seat: number): Moment {
  return {
    view: { ...view, turn: { ...view.turn, seat }, pending: { seat, kind: "main_action" } },
    events,
  };
}

/** The same moment with a Supply of `supply` cards and a Discard of `discard`, from real cards. */
export function withPiles({ view, events }: Moment, supply: number, discard: number): Moment {
  const pool = [...view.supply, ...view.discard, ...view.hand];
  const take = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, at) => ({
      ...pool[at % pool.length],
      instance: `${prefix}${String(at)}`,
    }));
  const more = take(Math.max(0, supply - view.supply.length), "sx");
  return {
    view: {
      ...view,
      supply: [...view.supply, ...more].slice(0, supply),
      discard: take(discard, "dx"),
      discardCount: discard,
    },
    events,
  };
}

/** One more turn each after `end`: the same table with `turnsLeft`, while `seat` decides. */
export function goingOn({ view, events }: Moment, turnsLeft: number, seat = 1): Moment {
  const number = view.turn.number + 1;
  const kind = "main_action";
  return {
    view: {
      ...view,
      turn: { number, seat, step: kind },
      result: null,
      extraRound: { turnsLeft, previousWinners: view.result?.winners ?? [] },
      pending:
        seat === view.you
          ? { id: `d${String(9000 + number)}`, seat, kind, options: [SKIP] }
          : { seat, kind },
    },
    events: [
      ...events,
      {
        type: "extra_round_started",
        turns: view.players.length,
        text: "The game goes on: one more turn each.",
      },
      {
        type: "turn_started",
        seat,
        turn: number,
        text: `Player ${String(seat + 1)} started turn ${String(number)}.`,
      },
    ],
  };
}

const SKIP = { id: "skip", label: "Take no Main Action" };

/** The end of that round: you win what `previous` had won, or, with `kept`, they keep it. */
export function endedAgain(round: Moment, kept = false): Moment {
  const { view, events } = round;
  const previousWinners = view.extraRound?.previousWinners ?? [];
  const players = view.players.map((player) => {
    if (kept) return { ...player, credits: 9, colonists: 4, achievements: [] };
    return player.seat === 0 ? { ...player, credits: 24, colonists: 11 } : player;
  });
  const result = {
    reason: "victory" as const,
    winners: kept ? [...previousWinners] : [0],
    scores: players.map(({ seat }) => (kept ? 0 : seat === 0 ? 2 : 0)),
  };
  const names = result.winners.map((seat) => `Player ${String(seat + 1)}`).join(" and ");
  const end = {
    type: "game_ended" as const,
    ...result,
    text: `The game ended with ${names} winning.`,
  };
  return {
    view: {
      ...view,
      players,
      turn: { ...view.turn, number: view.turn.number + view.players.length },
      pending: null,
      result,
      extraRound: { turnsLeft: 0, previousWinners },
    },
    events: [...events, end],
  };
}
