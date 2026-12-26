// What a decision's sheet shows beside its buttons (architecture, Phone table,
// Decisions): the card in question, the players with their counters, or the
// Stations as switches. A pure function of the view. When the view lacks what
// a body needs, or the kind is new, the body is the plain list of options, so
// every decision stays answerable.

import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { flipOf, type Flip } from "../table/flip/selection.ts";
import { cardQuestion, effectsOf, type CardQuestion, type Effect } from "../words/question.ts";
import { choiceOf, type Asked, type Choice } from "./decision-model.ts";

/** The sheet's title: who played what for a defence, else null for the kind's own title. */
export { defenceTitle as bodyTitle } from "../words/question.ts";

type Player = GameView["players"][number];

export interface PlayerChoice {
  readonly player: Player;
  readonly choice: Choice;
}

export interface EffectChoice extends Effect {
  readonly choice: Choice;
}

export type Body =
  | { readonly kind: "list" }
  | (CardQuestion & { readonly kind: "card"; readonly choices: readonly Choice[] })
  | { readonly kind: "cards"; readonly items: readonly EffectChoice[] }
  | {
      readonly kind: "players";
      readonly items: readonly PlayerChoice[];
      /** The Stations are exchanged: each player's lies beside their name. */
      readonly stations: boolean;
    }
  | {
      readonly kind: "stations";
      readonly players: readonly Player[];
      readonly flip: Flip;
    };

const LIST: Body = { kind: "list" };

/** Every item made, or null when one could not be. */
function all<Item>(items: readonly (Item | null)[]): readonly Item[] | null {
  const made = items.filter((item): item is Item => item !== null);
  return made.length === items.length ? made : null;
}

/** `history` is what you were told, oldest first: it names a card that has just left the table. */
export function bodyOf(view: GameView, asked: Asked, history?: GameState["events"]): Body {
  const { options } = asked;
  switch (asked.kind) {
    case "defence":
    case "choose_one":
    case "defer": {
      const question = cardQuestion(view, asked, history);
      if (question.cardId === null && asked.kind !== "defence") return LIST;
      const choices = question.options.map((option) => choiceOf(view, asked, option));
      return { kind: "card", ...question, choices };
    }
    case "order": {
      const items = effectsOf(view, asked, history).map((effect) => ({
        ...effect,
        choice: choiceOf(view, asked, effect.option),
      }));
      return { kind: "cards", items };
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
      const flip = flipOf(view, asked);
      if (flip === null || flip.others.length > 0 || flip.offered.size === 0) return LIST;
      const players = view.players.filter(({ seat }) => flip.offered.has(seat));
      return { kind: "stations", players, flip };
    }
    default:
      return LIST;
  }
}
