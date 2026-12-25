// The words both tables use for a Station and for a Flip (architecture, Screens).

import type { GameView } from "../../protocol/messages.ts";

/** The other face of a Station that this view may know, or null (R2.4). */
export function stationBack({
  side,
  named,
}: GameView["players"][number]["base"]["station"]): string | null {
  return side === "named" ? "stn-terran-outpost" : named;
}

/**
 * What a Flip of these seats does: "flip Bea’s and Cy’s Stations", "flip your Station and Bea’s",
 * or how many from three on.
 */
export function flipping(view: GameView, seats: readonly number[]): string {
  if (seats.length === 0) return "flip no Stations";
  if (seats.length > 2) return `flip ${String(seats.length)} Stations`;
  const others = seats.flatMap((seat) => {
    const name = view.players.find((player) => player.seat === seat)?.name ?? "a player";
    return seat === view.you ? [] : [`${name}’s`];
  });
  if (others.length < seats.length) return `flip ${["your Station", ...others].join(" and ")}`;
  return `flip ${others.join(" and ")} ${seats.length === 1 ? "Station" : "Stations"}`;
}
