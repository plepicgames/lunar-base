// What a decision's sheet shows beside its buttons (architecture, Phone table,
// Decisions): the card in question, the players with their counters, or the
// Stations as switches. A pure function of the view. When the view lacks what
// a body needs, or the kind is new, the body is the plain list of options, so
// every decision stays answerable.

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { cardIdOf } from "../table/card-options.ts";
import { choiceOf, type Asked, type Choice, type Option } from "./decision-model.ts";

type Player = GameView["players"][number];

export interface PlayerChoice {
  readonly player: Player;
  readonly choice: Choice;
}

export interface CardChoice {
  readonly instance: string;
  readonly cardId: string;
  readonly choice: Choice;
}

/** A set of Stations that one option Flips. */
export interface StationSet {
  readonly seats: readonly number[];
  readonly choice: Choice;
}

export type Body =
  | { readonly kind: "list" }
  | {
      readonly kind: "card";
      readonly cardId: string;
      /** A line under the card's text. */
      readonly note: string | null;
      readonly choices: readonly Choice[];
      /** The option that does nothing, drawn quieter than the rest. */
      readonly quiet: string | null;
    }
  | {
      readonly kind: "cards";
      readonly items: readonly CardChoice[];
    }
  | {
      readonly kind: "players";
      readonly items: readonly PlayerChoice[];
      /** The Stations are exchanged: each player's lies beside their name. */
      readonly stations: boolean;
    }
  | {
      readonly kind: "stations";
      readonly players: readonly Player[];
      readonly sets: readonly StationSet[];
    };

const LIST: Body = { kind: "list" };

function cardOf(view: GameView, option: Option): string | null {
  return typeof option.card === "string" ? cardIdOf(view, option.card) : null;
}

function seatsOf(option: Option): readonly number[] | null {
  const { seats } = option;
  if (!Array.isArray(seats)) return null;
  const numbers = seats.filter((seat): seat is number => typeof seat === "number");
  return numbers.length === seats.length ? numbers : null;
}

/** Every item made, or null when one could not be. */
function all<Item>(items: readonly (Item | null)[]): readonly Item[] | null {
  const made = items.filter((item): item is Item => item !== null);
  return made.length === items.length ? made : null;
}

function defence(view: GameView, asked: Asked): Body {
  const agent = view.play.at(-1);
  if (agent === undefined) return LIST;
  const last = (option: Option) => (option.id === "decline" ? 1 : 0);
  return {
    kind: "card",
    cardId: agent.cardId,
    note: "You may defend with an Influence from your hand.",
    choices: [...asked.options]
      .sort((one, other) => last(one) - last(other))
      .map((option) => choiceOf(view, asked, option)),
    quiet: "decline",
  };
}

export function bodyOf(view: GameView, asked: Asked): Body {
  const { options } = asked;
  switch (asked.kind) {
    case "defence":
      return defence(view, asked);
    case "choose_one":
    case "defer": {
      const cardId = cardOf(view, options[0]);
      if (cardId === null) return LIST;
      const choices = options.map((option) => choiceOf(view, asked, option));
      return { kind: "card", cardId, note: null, choices, quiet: null };
    }
    case "order": {
      const items = all(
        options.map((option) => {
          const { card } = option;
          const cardId = cardOf(view, option);
          return typeof card !== "string" || cardId === null
            ? null
            : { instance: card, cardId, choice: choiceOf(view, asked, option) };
        }),
      );
      return items === null ? LIST : { kind: "cards", items };
    }
    case "target":
    case "exchange_station": {
      const items = all(
        options.map((option) => {
          const player = view.players.find(({ seat }) => seat === option.target);
          return player === undefined ? null : { player, choice: choiceOf(view, asked, option) };
        }),
      );
      if (items === null) return LIST;
      return { kind: "players", items, stations: asked.kind === "exchange_station" };
    }
    case "flip": {
      const sets = all(
        options.map((option) => {
          const seats = seatsOf(option);
          return seats === null ? null : { seats, choice: choiceOf(view, asked, option) };
        }),
      );
      if (sets === null) return LIST;
      const named = new Set(sets.flatMap(({ seats }) => seats));
      const players = view.players.filter(({ seat }) => named.has(seat));
      return players.length < named.size || named.size === 0
        ? LIST
        : { kind: "stations", players, sets };
    }
    default:
      return LIST;
  }
}

/** The sheet's title: who played what for a defence, else null for the kind's own title. */
export function bodyTitle(view: GameView, asked: Asked): string | null {
  const agent = view.play.at(-1);
  if (asked.kind !== "defence" || agent === undefined) return null;
  const actor = asked.options.find((option) => typeof option.actor === "number")?.actor;
  const player = view.players.find(({ seat }) => seat === actor);
  if (player === undefined) return null;
  return `${player.seat === view.you ? "You" : player.name} played ${cardName(agent.cardId)}`;
}

/** The most Stations one option Flips. */
export function mostStations(sets: readonly StationSet[]): number {
  return Math.max(...sets.map(({ seats }) => seats.length));
}

/** The option that Flips exactly the Stations chosen, or null when none does. */
export function setOf(sets: readonly StationSet[], chosen: ReadonlySet<number>): StationSet | null {
  return (
    sets.find(
      ({ seats }) => seats.length === chosen.size && seats.every((seat) => chosen.has(seat)),
    ) ?? null
  );
}

/**
 * The Stations chosen after a tap on `seat`'s switch. Where only one may turn, a tap on another
 * moves the choice to it; where every place is taken, a tap on another changes nothing.
 */
export function toggled(
  chosen: ReadonlySet<number>,
  seat: number,
  most: number,
): ReadonlySet<number> {
  if (chosen.has(seat)) return new Set([...chosen].filter((other) => other !== seat));
  if (most === 1) return new Set([seat]);
  return chosen.size >= most ? chosen : new Set([...chosen, seat]);
}
