// The words of the log that both tables show (architecture, Behaviour and Phone table).

import type { GameView } from "../../protocol/messages.ts";
import { withNames } from "./decisions.ts";

/** Whose turn begins: "Turn 21 · Ann (you)". `you` is null for somebody who only watches. */
export function turnHeading(
  { turn, seat }: { readonly turn: number; readonly seat: number },
  players: GameView["players"],
  you: number | null,
): string {
  const name = withNames(`Player ${String(seat + 1)}`, players);
  return `Turn ${String(turn)} · ${name}${seat === you ? " (you)" : ""}`;
}
