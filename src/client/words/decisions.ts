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

/** The seat that `distinctNames` puts behind a name. */
const SEAT = / \(seat \d+\)$/;

/** Whether a name ends in a seat, which must not be cut off. */
export const endsInSeat = (name: string): boolean => SEAT.test(name);

/**
 * The view with every name used once. A person may have the name of a "Bot 2", so players who share
 * a name, in any letter case, get their seat behind it: "Bot 2 (seat 3)". With no shared name it is
 * the same object.
 */
export function distinctNames(view: GameView): GameView {
  const { players } = view;
  const seated = new Set<number>();
  const shown = () =>
    players.map((player) =>
      seated.has(player.seat)
        ? { ...player, name: `${player.name} (seat ${String(player.seat + 1)})` }
        : player,
    );
  // A longer name may be somebody's own: look again until no two are alike.
  for (;;) {
    const names = shown().map(({ name }) => name.toLowerCase());
    const shared = players.filter(
      ({ seat }, at) =>
        !seated.has(seat) && names.some((name, other) => other !== at && name === names[at]),
    );
    if (shared.length === 0) break;
    for (const { seat } of shared) seated.add(seat);
  }
  return seated.size === 0 ? view : { ...view, players: shown() };
}
