import { supplyInfluenceText } from "../../src/client/cards.ts";
import { viewFor } from "../../src/engine/index.ts";
import { play, seededPicker } from "../../src/engine/testing/play.ts";
import type { GameView } from "../../src/protocol/messages.ts";
import { NAMES } from "./table.ts";

const SEATS = NAMES.length;
const GAMES = 60;
const TURNS = 40;

/** How many cards of Supply have their effect printed under them. */
const printedEffects = ({ supply }: Pick<GameView, "supply">): number =>
  supply.filter(({ cardId }) => supplyInfluenceText(cardId) !== null).length;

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
      const you = state.pending.seat;
      const seen = viewFor(state, you);
      if (printedEffects(seen) !== printed) continue;
      const players = seen.players.map((player, seat) => ({
        ...player,
        name: NAMES[(seat - you + SEATS) % SEATS],
        kind: "human" as const,
        connected: true,
      }));
      return { ...seen, players } as GameView;
    }
  }
  throw new Error(`No Build with ${String(printed)} printed effects in ${String(GAMES)} games`);
}
