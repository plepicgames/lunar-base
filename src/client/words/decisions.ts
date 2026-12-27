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

/** The button that sets a decision aside, without an answer. */
export const HIDE_CHOICES = "Hide and look at the table";

/** What a table of kinds says of `kind`. A kind such as "constructor" finds nothing inherited. */
export function ofKind<T>(table: Readonly<Record<string, T>>, kind: string): T | undefined {
  return Object.hasOwn(table, kind) ? table[kind] : undefined;
}

/**
 * What each decision asks: its title on both tables, the words after another player's name, and the
 * phone's hint how to answer. The desktop table is answered in other places, so its hints are its own.
 */
export const ASKS: Readonly<Record<string, readonly [string, string, string]>> = {
  main_action: [
    "Choose a Main Action",
    "is choosing a Main Action",
    "Tap a glowing card on your Base",
  ],
  draft: ["Draft a card", "is drafting a card", "Pick a glowing card in Supply"],
  build: ["Build", "is building", "Tap a glowing Module"],
  agent: ["Play an Agent", "may play an Agent", "Tap a glowing Agent"],
  discard: ["Discard a card", "is discarding", "Tap a glowing card in your hand"],
  resell: ["Resell a card", "is reselling", "Pick a glowing card in Supply"],
  target: ["Choose a player", "is choosing a target", "Compare the players, then choose"],
  defence: ["Defend against Agent", "is deciding on a defence", "An Agent action reaches you"],
  defer: ["Now or later", "is deciding when", "Resolve the Module's text now or later"],
  order: ["Choose the order", "is choosing an order", "Which effect resolves next"],
  choose_one: ["Choose one", "is choosing one", "Read the card, then choose"],
  flip: ["Flip Stations", "is flipping Stations", "Choose the Stations to Flip"],
  steal_module: ["Steal a Module", "is choosing a Module to steal", "Tap a glowing Module"],
  exchange_station: ["Exchange Stations", "is exchanging Stations", "Choose whose Station"],
};

/** What a decision of `kind` asks of you, without a full stop. */
export function decisionTitle(kind: string): string {
  return ofKind(ASKS, kind)?.[0] ?? "Choose an option";
}

/** Who decides and what, without a full stop: "Bea is building". */
export function waitingLine(kind: string, name: string): string {
  return `${name} ${ofKind(ASKS, kind)?.[1] ?? "is deciding"}`;
}

/** What a table says while it asks you nothing, without a full stop. */
export function statusLine({ pending, players }: GameView): string {
  if (pending === null) return "Waiting for the next decision";
  const { kind, seat } = pending;
  return waitingLine(kind, players[seat]?.name ?? `Seat ${String(seat + 1)}`);
}

/** A player as a table names them: `own` is the name alone where `distinctNames` put a seat behind it. */
export interface Named {
  readonly name: string;
  readonly own?: string;
}

/**
 * The view with every name used once. A person may have the name of a "Bot 2", so players who share
 * a name, in any letter case, get their seat behind it: "Bot 2 (seat 3)". A narrow place draws that
 * as "Bot 2 (3)", which is no other player's name either. With no shared name it is the same object.
 */
export function distinctNames(view: GameView): GameView {
  const { players } = view;
  const seated = new Set<number>();
  const drawn = ({ name, seat }: { readonly name: string; readonly seat: number }) =>
    seated.has(seat)
      ? [`${name} (seat ${String(seat + 1)})`, `${name} (${String(seat + 1)})`]
      : [name];
  // A longer name may be somebody's own: look again until no two are alike.
  for (;;) {
    const all = players.map((player) => drawn(player).map((name) => name.toLowerCase()));
    const shared = players.filter(
      ({ seat }, at) =>
        !seated.has(seat) &&
        all.some((names, other) => other !== at && names.some((name) => all[at].includes(name))),
    );
    if (shared.length === 0) break;
    for (const { seat } of shared) seated.add(seat);
  }
  if (seated.size === 0) return view;
  const named = players.map((player) =>
    seated.has(player.seat) ? { ...player, name: drawn(player)[0], own: player.name } : player,
  );
  return { ...view, players: named };
}
