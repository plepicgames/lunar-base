// The fixed games of the phone table's pictures and tests (docs/working/mobile-take2/plan.md).
// Each is a real game of the built-in players, the same each time: a seed names it. The late
// game is the game of the concept's mockups.

import type { Page, WebSocketRoute } from "@playwright/test";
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
import { expect } from "../fixtures.ts";
import { clock } from "./touch.ts";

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
    const option = await makers[pending.seat].decide(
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

export interface FakeServer {
  /** Everything the page sent, in order. */
  readonly sent: ClientMessage[];
  /** The choices among them. */
  readonly decided: () => { decision: string; option: string }[];
  /** Sends the next update of the game, or of another game, as the server does after a choice. */
  readonly update: (moment: Moment, game?: string) => void;
  /** The player has no game now: the lobby with `games`, or the game among them they wait in. */
  readonly lobby: (games: readonly LobbyGame[]) => void;
  /** Refuses the last choice. */
  readonly refuse: (code: ErrorCode) => void;
  /** Closes the socket, as a phone's lock screen does; the page's reconnect is held unanswered. */
  readonly drop: () => void;
  /** Answers the held reconnect with the latest moment. */
  readonly restore: () => void;
}

/** Opens the table on `moment` with a stand-in for the server, and waits for its images. */
export async function openTable(page: Page, moment: Moment, query = ""): Promise<FakeServer> {
  const server = await standIn(page, moment);
  await page.goto(`./${query}`);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  // By the mouse: after a finger the table would take no touch at first (settling.ts).
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  // The plain table has no layout.
  const table = query === "?plain=1" ? 'section[aria-label="Table"]' : "[data-layout]";
  await expect(page.locator(table)).toBeAttached();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  return server;
}

/** The table with the page's clock held still: a wait is exact and takes no real time. */
export async function openHeld(page: Page, moment: Moment): Promise<FakeServer> {
  await clock.hold(page);
  const server = await openTable(page, moment);
  await clock.still(page);
  return server;
}

/** Opens the Name screen with a stand-in for the server that has `games` open and none of yours. */
export async function openLobby(page: Page, games: readonly LobbyGame[]): Promise<FakeServer> {
  const server = await standIn(page, games);
  await page.goto("./");
  await expect(page.getByRole("button", { name: "Enter the lobby" })).toBeEnabled();
  return server;
}

/** The stand-in: it greets a player with `first`, a game of theirs or the open games. */
async function standIn(page: Page, first: Moment | readonly LobbyGame[]): Promise<FakeServer> {
  const sent: ClientMessage[] = [];
  const open: { socket?: WebSocketRoute; held?: WebSocketRoute } = {};
  let latest = first;
  let dropped = false;
  let seq = 1;
  const message = (now: Moment | readonly LobbyGame[], game = "g1") =>
    JSON.stringify(
      "view" in now
        ? { type: "game.update", game, seq: seq++, ...now }
        : { type: "lobby.state", games: now },
    );
  const token = "0123456789abcdef0123456789abcdef";
  const greet = (socket: WebSocketRoute) => {
    socket.send(JSON.stringify({ type: "welcome", protocol: 1, token, name: "Ann", jev: false }));
    socket.send(message(latest));
  };
  await page.routeWebSocket("**/ws", (socket) => {
    open.socket = socket;
    socket.onMessage((raw) => {
      const received = JSON.parse(String(raw)) as ClientMessage;
      sent.push(received);
      if (received.type !== "hello") return;
      if (dropped) open.held = socket;
      else greet(socket);
    });
  });
  return {
    sent,
    decided: () =>
      sent.flatMap((message) =>
        message.type === "game.decide"
          ? [{ decision: message.decision, option: message.option }]
          : [],
      ),
    update: (next, game) => {
      latest = next;
      open.socket?.send(message(next, game));
    },
    lobby: (games) => {
      latest = games;
      open.socket?.send(message(games));
    },
    refuse: (code) => {
      open.socket?.send(JSON.stringify({ type: "error", code, message: "Not now." }));
    },
    drop: () => {
      dropped = true;
      void open.socket?.close();
    },
    restore: () => {
      dropped = false;
      if (open.held !== undefined) greet(open.held);
    },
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
