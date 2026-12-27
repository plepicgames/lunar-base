// The words of the log that both tables show (architecture, Behaviour and Phone table).

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import type { LogEvent } from "../table/Log.tsx";
import { withNames } from "./decisions.ts";

/** The divider before the first event after your last choice. */
export const SINCE_CHOICE = "Since your last choice";

interface NamedCard {
  readonly instance: string;
  readonly cardId: string;
}

/** A private look at another player's hand. The other players are told of it without the cards. */
export type SeenHand = Extract<LogEvent, { type: "hand_seen" }> & {
  readonly cards: readonly NamedCard[];
};

export const isSeenHand = (event: LogEvent): event is SeenHand =>
  event.type === "hand_seen" && "cards" in event;

/** The cards an event names, as far as this seat was told. */
export function cardsOf(event: LogEvent | undefined): readonly NamedCard[] {
  if (event === undefined) return [];
  if ("card" in event) return [event.card];
  if (isSeenHand(event) || event.type === "influences_revealed") return event.cards;
  if (event.type === "station_flipped") return event.flips.map((flip) => flip.card);
  return [];
}

/**
 * A sentence cut at the names of `cards`: text with the players' names in it, and each card's name
 * with its card. The engine's own words are cut first, so a player named "Depot" is never a card.
 * Cards of one name come in the order of `cards`; the last of them may be named again.
 */
export function sentenceParts(
  text: string,
  cards: readonly NamedCard[],
  players: GameView["players"],
): readonly (string | { readonly name: string; readonly card: NamedCard })[] {
  let names = cards.map((card) => ({ card, name: cardName(card.cardId) }));
  const parts = [];
  let rest = text;
  while (rest.length > 0) {
    const matches = names
      .map(({ card, name }) => ({ card, name, at: rest.indexOf(name) }))
      .filter((match) => match.at >= 0);
    matches.sort((a, b) => a.at - b.at || b.name.length - a.name.length);
    if (matches.length === 0) {
      parts.push(withNames(rest, players));
      break;
    }
    const { card, name, at } = matches[0];
    if (at > 0) parts.push(withNames(rest.slice(0, at), players));
    parts.push({ name, card });
    if (matches.some((match) => match.card !== card && match.name === name))
      names = names.filter((one) => one.card !== card);
    rest = rest.slice(at + name.length);
  }
  return parts;
}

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
