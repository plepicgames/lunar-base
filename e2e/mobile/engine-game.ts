import { supplyInfluenceText } from "../../src/client/cards.ts";
import { eventFor, viewFor, type GameState, type ViewEvent } from "../../src/engine/index.ts";
import { play, seededPicker, type Played } from "../../src/engine/testing/play.ts";
import type { GameView } from "../../src/protocol/messages.ts";
import { NAMES } from "./table.ts";

const SEATS = NAMES.length;
const GAMES = 60;
const TURNS = 40;

/** How many cards of Supply have their effect printed under them. */
const printedEffects = ({ supply }: Pick<GameView, "supply">): number =>
  supply.filter(({ cardId }) => supplyInfluenceText(cardId) !== null).length;

/** The view the server sends this player, who is Ann. */
function seenBy(state: GameState, you: number): GameView {
  const seen = viewFor(state, you);
  const seats = seen.players.length;
  const players = seen.players.map((player, seat) => ({
    ...player,
    name: NAMES[(seat - you + seats) % seats],
    kind: "human" as const,
    connected: true,
  }));
  return { ...seen, players } as GameView;
}

type Pending = NonNullable<GameState["pending"]>;

/**
 * The first decision that six random players of the engine come to with `printed` effects in
 * Supply and that `fits`, as the player who decides sees it. The same one each time: a seed names
 * each game.
 */
function engineDecision(
  what: string,
  printed: number,
  kickstarter: boolean,
  fits: (pending: Pending) => boolean,
): GameView {
  for (let game = 0; game < GAMES; game += 1) {
    const seed = `table-${String(game)}`;
    const config = { seats: SEATS, influences: true, kickstarter };
    for (const state of play(config, seed, seededPicker(seed), TURNS).states) {
      if (!state.pending || !fits(state.pending)) continue;
      const seen = seenBy(state, state.pending.seat);
      if (printedEffects(seen) === printed) return seen;
    }
  }
  throw new Error(`No ${what} with ${String(printed)} printed effects in ${String(GAMES)} games`);
}

export function engineBuild(printed: number, kickstarter = false): GameView {
  return engineDecision(
    "Build",
    printed,
    kickstarter,
    ({ kind, options }) => kind === "build" && options.length >= 3,
  );
}

/** Double Agent's target: each of the six players, you too, has a button with the longest label. */
export function engineDoubleAgent(printed: number, kickstarter = false): GameView {
  return engineDecision(
    "Double Agent",
    printed,
    kickstarter,
    ({ kind, options }) =>
      kind === "target" && options.length === SEATS && options.every((option) => "seats" in option),
  );
}

/** A Flip of any two of the six Stations, yours too, picked on the players and confirmed. */
export function engineFlip(printed: number, kickstarter = false): GameView {
  return engineDecision(
    "Flip",
    printed,
    kickstarter,
    ({ kind, options }) =>
      kind === "flip" && options.every(({ seats }) => Array.isArray(seats) && seats.length === 2),
  );
}

interface SupplyChange {
  readonly before: GameView;
  readonly after: GameView;
  /** What happened between the two, as the same player sees it. */
  readonly events: readonly ViewEvent[];
  /** The place in Supply of the card that goes. The next card takes it, and answers `after`. */
  readonly place: number;
}

/** The step of a game before `index` and the one at it, as the player who decides then sees them. */
function changeAt(game: Played, index: number, place: number): SupplyChange | null {
  const you = game.states[index].pending?.seat;
  if (index === 0 || you === undefined || game.states[index - 1].pending?.seat === you) return null;
  const [before, after] = [seenBy(game.states[index - 1], you), seenBy(game.states[index], you)];
  const next = after.supply.at(place)?.instance;
  if (next === undefined || next === before.supply.at(place)?.instance) return null;
  if (!game.states[index].pending?.options.some(({ card }) => card === next)) return null;
  const seen = game.events[index].map((event) => eventFor(event, you));
  return { before, after, place, events: seen.filter((event) => event !== null) };
}

const playTwo = (seed: string): Played =>
  play({ seats: 2, influences: true, kickstarter: false }, seed, seededPicker(seed), TURNS);

/**
 * Two views of one player, one choice of the other player apart: a card of Supply goes, the next
 * one moves into its place and answers the decision that is now this player's.
 */
export function engineSupplyChange(): SupplyChange {
  for (let game = 0; game < GAMES; game += 1) {
    const played = playTwo(`table-${String(game)}`);
    for (const index of played.states.keys()) {
      // One of the first two, which the lowest phone shows without a scroll.
      const change = changeAt(played, index, 0) ?? changeAt(played, index, 1);
      if (change !== null) return change;
    }
  }
  throw new Error(`No card of Supply makes room for one that answers in ${String(GAMES)} games`);
}

/** The same where the next card has a short label: Rover is Resold and Laika Memorial can be. */
export function engineLaikaAnswers(): SupplyChange {
  const change = changeAt(playTwo("137"), 72, 3);
  if (change?.after.supply[3].cardId !== "mod-laika-memorial") throw new Error("Another game");
  return change;
}
