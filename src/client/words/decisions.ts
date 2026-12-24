// The words both tables use for a decision (architecture, Screens). The engine
// knows seats, not names: its labels and sentences say "Player 2".

import type { GameView } from "../../protocol/messages.ts";

/**
 * The engine's text with each "Player N" replaced by the name of seat N - 1. One pass, so a name
 * is never read as a seat; a seat that is not in `players` keeps the engine's words.
 */
export function withNames(text: string, players: GameView["players"]): string {
  return text.replace(/\bPlayer (\d+)\b/g, (whole, number: string) => {
    return players.find(({ seat }) => seat === Number(number) - 1)?.name ?? whole;
  });
}
