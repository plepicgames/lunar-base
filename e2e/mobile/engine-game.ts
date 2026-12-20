import { supplyInfluenceText } from "../../src/client/cards.ts";
import { eventFor, viewFor, type GameState, type ViewEvent } from "../../src/engine/index.ts";
import { play, seededPicker } from "../../src/engine/testing/play.ts";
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

/**
 * The first Build that six random players of the engine come to with `printed` effects in Supply,
 * as the player who Builds sees it. The same one each time: a seed names each game.
 */
export function engineBuild(printed: number, kickstarter = false): GameView {
  for (let game = 0; game < GAMES; game += 1) {
    const seed = `table-${String(game)}`;
    const config = { seats: SEATS, influences: true, kickstarter };
    for (const state of play(config, seed, seededPicker(seed), TURNS).states) {
      if (state.pending?.kind !== "build" || state.pending.options.length < 3) continue;
      const seen = seenBy(state, state.pending.seat);
      if (printedEffects(seen) === printed) return seen;
    }
  }
  throw new Error(`No Build with ${String(printed)} printed effects in ${String(GAMES)} games`);
}

interface SupplyChange {
  readonly before: GameView;
  readonly after: GameView;
  /** What happened between the two, as the same player sees it. */
  readonly events: readonly ViewEvent[];
  /** The place in Supply of the card that goes. The next card takes it, and answers `after`. */
  readonly place: number;
}

/**
 * Two views of one player, one choice of the other player apart: a card of Supply goes, the next
 * one moves into its place and answers the decision that is now this player's.
 */
export function engineSupplyChange(): SupplyChange {
  for (let game = 0; game < GAMES; game += 1) {
    const seed = `table-${String(game)}`;
    const config = { seats: 2, influences: true, kickstarter: false };
    const { states, events } = play(config, seed, seededPicker(seed), TURNS);
    for (const [index, state] of states.entries()) {
      const you = state.pending?.seat;
      if (index === 0 || you === undefined || states[index - 1].pending?.seat === you) continue;
      const before = seenBy(states[index - 1], you);
      const after = seenBy(state, you);
      const answers = new Set(state.pending?.options.map(({ card }) => card));
      const place = before.supply.findIndex(({ instance }, at) => {
        const next = after.supply.at(at)?.instance;
        return next !== undefined && next !== instance && answers.has(next);
      });
      // One of the first two, which the lowest phone shows without a scroll.
      if (place !== 0 && place !== 1) continue;
      const seen = events[index].map((event) => eventFor(event, you));
      return { before, after, place, events: seen.filter((event) => event !== null) };
    }
  }
  throw new Error(`No card of Supply makes room for one that answers in ${String(GAMES)} games`);
}
