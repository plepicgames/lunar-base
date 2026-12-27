// The options of your pending decision and the card or the player that stands for each, for both
// tables (rules, section 13). The engine names them; the client only looks them up.

import type { GameView } from "../../protocol/messages.ts";
import { cardType } from "../cards.ts";
import type { CardTag } from "../cards/Tag.tsx";
import { ofKind, withNames } from "../words/decisions.ts";

/** D1 play an Agent, D4 Draft, D5 Discard and D8 Resell pick a card. */
const CARD_KINDS: ReadonlyMap<string, CardTag["verb"]> = new Map([
  ["agent", "Play"],
  ["draft", "Draft"],
  ["discard", "Discard"],
  ["resell", "Resell"],
]);
/** The kinds whose `price` the seat pays. A Resell earns a Credit (R7.9): no number there. */
const PAID_KINDS: ReadonlySet<string> = new Set(["agent", "draft"]);

export interface CardOption {
  readonly decision: string;
  readonly option: string;
  readonly label: string;
  readonly tag: CardTag;
}

type Pending = NonNullable<GameView["pending"]>;
export type Asked = Extract<Pending, { options: unknown }>;
export type Option = Asked["options"][number];

/** Your pending decision when it asks you, else null. */
export function yourDecision(view: GameView): Asked | null {
  const { pending } = view;
  return pending !== null && "options" in pending && pending.seat === view.you ? pending : null;
}

/** Where the cards that answer a decision lie. */
export type Where = "hand" | "supply" | "base";

/** The kinds that a card on the table answers. */
export const CARD_WHERE: Readonly<Record<string, Where>> = {
  agent: "hand",
  discard: "hand",
  draft: "supply",
  resell: "supply",
  main_action: "base",
  steal_module: "base",
  exchange_station: "base",
};

/** A card as the view shows it, wherever it lies. */
type Shown = GameView["hand"][number];

/** An option and what stands for it on the table: nothing, when the view does not show that. */
export interface Offer {
  readonly option: Option;
  /** The card, where the cards of this kind lie. For an exchange it is the player's Station. */
  readonly card: Shown | null;
  /** The player who is the target, or on whose Base the card lies. */
  readonly player: GameView["players"][number] | null;
}

/** Every option of your decision, in the engine's order. */
export function offersOf(view: GameView, { kind, options }: Asked): readonly Offer[] {
  // A Module to Build is picked in your hand, but its place is the answer.
  const where = kind === "build" ? "hand" : ofKind(CARD_WHERE, kind);
  return options.map((option) => {
    const { card, target } = option;
    const among = (cards: readonly Shown[]) => cards.find(({ instance }) => instance === card);
    if (where === "hand" || where === "supply")
      return { option, card: among(view[where]) ?? null, player: null };
    if (kind === "target" || kind === "exchange_station") {
      const player = view.players.find(({ seat }) => seat === target) ?? null;
      return { option, card: (where && player?.base.station) ?? null, player };
    }
    // A Module to steal lies on the Base of its target.
    for (const player of where === undefined ? [] : view.players) {
      const { station, modules } = player.base;
      const found =
        target === undefined || target === player.seat
          ? among(kind === "main_action" ? [station, ...modules] : modules)
          : undefined;
      if (found !== undefined) return { option, card: found, player };
    }
    return { option, card: null, player: null };
  });
}

/** The offers with a control of their own on the desktop: the first of each card or player. */
export function carriedOffers(view: GameView, asked: Asked): readonly Offer[] {
  const taken = new Set<string | number>();
  return offersOf(view, asked).filter(({ card, player }) => {
    const key = card?.instance ?? player?.seat;
    if (key === undefined || taken.has(key)) return false;
    taken.add(key);
    return true;
  });
}

/** The options under the card of each, or under null, in the engine's order. */
export function byCard(view: GameView, asked: Asked): ReadonlyMap<Shown | null, readonly Option[]> {
  const groups = new Map<Shown | null, Option[]>();
  for (const { option, card } of offersOf(view, asked))
    groups.set(card, [...(groups.get(card) ?? []), option]);
  return groups;
}

/** Drafting a Module or an Agent is free by rule: only an Influence can cost there (R12.6). */
function freeDraft({ cardId }: Shown): boolean {
  const type = cardType(cardId);
  return type === "module" || type === "agent";
}

/**
 * The tag of `card`, which an option points at: the verb of its kind and the engine's price. Once
 * one card of a Draft has a price, the free ones say 0 beside it.
 */
function optionTag({ kind, options }: Asked, { price }: Option, card: Shown): CardTag | null {
  const verb = CARD_KINDS.get(kind);
  if (verb === undefined) return null;
  if (!PAID_KINDS.has(kind)) return { verb };
  if (typeof price === "number") return { verb, price };
  const beside = options.some((other) => typeof other.price === "number");
  return kind === "draft" && price === undefined && beside && freeDraft(card)
    ? { verb, price: 0 }
    : { verb };
}

/** Card instance to the option that picks it, for the kinds that a card in hand or Supply answers. */
export function cardOptions(
  view: GameView,
  asked: Asked | null,
  carried: readonly Offer[],
): ReadonlyMap<string, CardOption> {
  const result = new Map<string, CardOption>();
  if (asked === null) return result;
  for (const { option, card } of carried) {
    const tag = card === null ? null : optionTag(asked, option, card);
    if (card !== null && tag !== null) {
      const label = withNames(option.label, view.players);
      result.set(card.instance, { decision: asked.id, option: option.id, label, tag });
    }
  }
  return result;
}

/** The catalogue id of a card instance anywhere the view shows one, or null. */
export function cardIdOf(view: GameView, instance: string): string | null {
  const bases = view.players.flatMap(({ base }) => [base.station, ...base.modules]);
  const places = [...bases, ...view.hand, ...view.supply, ...view.play, ...view.discard];
  return places.find((card) => card.instance === instance)?.cardId ?? null;
}
