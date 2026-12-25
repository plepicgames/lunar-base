// The words of the log that both tables show (architecture, Behaviour and Phone table).

import type { GameView } from "../../protocol/messages.ts";
import { withNames } from "./decisions.ts";

/**
 * Whose turn begins: "Turn 21 · Ann (you)". `you` is null for somebody who only watches. Null when
 * the event lacks a number, for the protocol checks only its type and its sentence.
 */
export function turnHeading(
  { turn, seat }: { readonly turn?: unknown; readonly seat?: unknown },
  players: GameView["players"],
  you: number | null,
): string | null {
  if (typeof turn !== "number" || typeof seat !== "number") return null;
  const name = withNames(`Player ${String(seat + 1)}`, players);
  return `Turn ${String(turn)} · ${name}${seat === you ? " (you)" : ""}`;
}
