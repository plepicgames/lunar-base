// What a question about a card tells the player, on both tables (architecture, Decisions, D3, D7,
// D12 and D13): the card, the lines beside it and who resolves an effect. A card that is not found
// costs only its own picture and text, so every option stays answerable.

import type { GameView } from "../../protocol/messages.ts";
import { cardName, cardTexts } from "../cards.ts";
import type { GameState } from "../connection.ts";
import { cardIdOf } from "../table/card-options.ts";

type Asked = Extract<NonNullable<GameView["pending"]>, { options: unknown }>;
type Option = Asked["options"][number];
/** What this seat was told, oldest first. */
type History = GameState["events"];

/** The id of the option of a defence that does nothing. */
export const DECLINE = "decline";

/** What a defence is against: the card of a Main Action, which its options name as `source`, else the Agent in play. */
function threatOf(view: GameView, { options }: Asked): { cardId: string; verb: string } | null {
  const source = options.find((option) => typeof option.source === "string")?.source;
  if (typeof source === "string") {
    const cardId = cardIdOf(view, source);
    return cardId === null ? null : { cardId, verb: "chose" };
  }
  const agent = view.play.at(-1);
  return agent === undefined ? null : { cardId: agent.cardId, verb: "played" };
}

/** Who played or chose what, for a defence: null for another kind, or when the view does not say it. */
export function defenceTitle(view: GameView, asked: Asked): string | null {
  const threat = asked.kind === "defence" ? threatOf(view, asked) : null;
  if (threat === null) return null;
  const actor = asked.options.find((option) => typeof option.actor === "number")?.actor;
  const player = view.players.find(({ seat }) => seat === actor);
  if (player === undefined) return null;
  return `${player.seat === view.you ? "You" : player.name} ${threat.verb} ${cardName(threat.cardId)}`;
}

/**
 * The actions that affect the one player who was chosen for them (`affectedBy` of the engine). A
 * Flip or a Discard of each opponent also reaches players whom nobody targeted: Double Agent Flips
 * the neighbours of its target.
 */
const TARGETS_YOU: ReadonlySet<unknown> = new Set([
  "steal_credits",
  "steal_module",
  "opponent_resells",
  "target_discards",
  "that_opponent_discards",
  "look_at_opponent_hand",
]);

/** The engine says which action a defence is against, and asks only a player whom it affects. */
function targetsYou({ options }: Asked): boolean {
  return options.some(
    ({ action }) =>
      typeof action === "object" &&
      action !== null &&
      "op" in action &&
      TARGETS_YOU.has(action["op"]),
  );
}

/** The card an option names, or null. One drafted into another hand is named by its public event. */
function cardOf(view: GameView, { card }: Option, history: History): string | null {
  if (typeof card !== "string") return null;
  const shown = cardIdOf(view, card);
  if (shown !== null) return shown;
  for (const event of history)
    if (event.type === "card_drafted" && event.card.instance === card) return event.card.cardId;
  return null;
}

/** What a defence, "Choose one" or "Now or later" is about. */
export interface CardQuestion {
  readonly cardId: string | null;
  /** The line to see first, or null. */
  readonly warning: string | null;
  /** What the card does, one paragraph for each printed block. */
  readonly texts: readonly string[];
  /** A line under them, or null. */
  readonly note: string | null;
  /** In the engine's order, but "Do not defend" last. */
  readonly options: readonly Option[];
}

export function cardQuestion(view: GameView, asked: Asked, history: History = []): CardQuestion {
  const { kind, options } = asked;
  if (kind !== "defence") {
    let cardId: string | null = null;
    for (const option of options) cardId ??= cardOf(view, option, history);
    const texts = cardId === null ? [] : cardTexts(cardId);
    return { cardId, warning: null, texts, note: null, options };
  }
  const cardId = threatOf(view, asked)?.cardId ?? null;
  const declines = ({ id }: Option) => Number(id === DECLINE);
  return {
    cardId,
    warning: targetsYou(asked) ? "You are a target." : null,
    texts: cardId === null ? ["An action is about to affect you or your Base."] : cardTexts(cardId),
    note: "You may defend with an Influence from your hand.",
    options: [...options].sort((one, other) => declines(one) - declines(other)),
  };
}

/** One effect of an order. */
export interface Effect {
  readonly option: Option;
  readonly cardId: string | null;
  /** What it does, which the first printed block of its card says. */
  readonly text: string | null;
  /** Who resolves it, when that is not the player who chooses. */
  readonly resolver: string | null;
}

/** The effects of an order, in the engine's order. */
export function effectsOf(view: GameView, asked: Asked, history: History = []): readonly Effect[] {
  return asked.options.map((option) => {
    const cardId = cardOf(view, option, history);
    const other = view.players.find(({ seat }) => seat === option.actor && seat !== asked.seat);
    return {
      option,
      cardId,
      text: cardId === null ? null : (cardTexts(cardId)[0] ?? null),
      resolver: other === undefined ? null : `${other.name} resolves this effect.`,
    };
  });
}
