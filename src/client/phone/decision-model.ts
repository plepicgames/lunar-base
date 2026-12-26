// What a pending decision asks of the phone table (architecture, Phone table,
// Decisions): the prompt's sentence, the cards that answer it and where they
// lie, the option of each card, and the options that name no card. A pure
// function of the view. Nothing here sends.

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import {
  byCard,
  CARD_WHERE,
  offersOf,
  yourDecision,
  type Asked,
  type Offer,
  type Option,
  type Where,
} from "../table/card-options.ts";
import { ASKS, ofKind, waitingLine, withNames } from "../words/decisions.ts";

export type { Asked, Option };

/** A button's worth of a decision: it sends `option` of `decision`, named by `label`. */
export interface Choice {
  readonly decision: string;
  readonly option: string;
  readonly label: string;
}

/** What the prompt's button opens: the decision's sheet, or Supply with its Pick tags. */
export type Opens = "decision" | "supply";

export interface DecisionModel {
  /** Your pending decision, or null while another player decides or nothing is asked. */
  readonly asked: Asked | null;
  /** The prompt's line: what to do, or who decides. */
  readonly line: string;
  /** For your decision, the line under it: how to answer. Null otherwise: the log speaks. */
  readonly hint: string | null;
  /** Card instance to the choices that send it, for every card that answers. */
  readonly cards: ReadonlyMap<string, readonly Choice[]>;
  readonly where: Where | null;
  /** The buttons that send from the prompt, at most two. */
  readonly loose: readonly Choice[];
  /** The prompt's button that opens a sheet, or null. */
  readonly opens: Opens | null;
  /** The seats of other players whose Base holds a Module that answers, in the engine's order. */
  readonly seats: readonly number[];
  /** Whether the table may open the sheet by itself when it is at rest (concept, rule 6). */
  readonly autoOpen: boolean;
}

/** What the decision sheet is called, by kind. */
export function sheetTitle(kind: string): string {
  if (kind === "main_action") return "Choose a main action";
  return ofKind(ASKS, kind)?.[0] ?? "Your decision";
}

/** Where a Module to steal lies in its Base, which tells a player little. */
const AT = / at -?\d+,-?\d+(?= from )/;

/** The engine's label; the place of a Module to steal only tells two of one name and owner apart. */
function labelOf(asked: Asked, { label }: Option): string {
  if (asked.kind !== "steal_module") return label;
  const short = label.replace(AT, "");
  const same = asked.options.filter((option) => option.label.replace(AT, "") === short);
  return same.length > 1 ? label : short;
}

export function choiceOf(view: GameView, asked: Asked, option: Option): Choice {
  const label = withNames(labelOf(asked, option), view.players);
  return { decision: asked.id, option: option.id, label };
}

/** The other players on whose Bases the cards of `offers` lie, in that order. */
function othersOf({ you }: GameView, offers: readonly Offer[]): readonly number[] {
  return [
    ...new Set(offers.flatMap(({ player }) => player?.seat ?? []).filter((seat) => seat !== you)),
  ];
}

export function decisionModel(view: GameView): DecisionModel {
  const { pending } = view;
  const asked = yourDecision(view);
  const empty = new Map<string, readonly Choice[]>();
  if (asked === null) {
    let line: string;
    if (view.result !== null) line = "The game is over";
    else if (pending === null) line = "Waiting for the next decision";
    else {
      const who = view.players[pending.seat]?.name ?? `Seat ${String(pending.seat + 1)}`;
      line = waitingLine(pending.kind, who);
    }
    const none = { cards: empty, where: null, loose: [], opens: null, seats: [], autoOpen: false };
    return { asked: null, line, hint: null, ...none };
  }
  const [line, , hint] = ofKind(ASKS, asked.kind) ?? [
    "Your decision",
    "",
    "Choose one of the options",
  ];
  const where = ofKind(CARD_WHERE, asked.kind) ?? null;
  const cards = new Map<string, Choice[]>();
  const loose: Choice[] = [];
  let stranded = false;
  const offers = offersOf(view, asked);
  for (const { option, card } of offers) {
    const choice = choiceOf(view, asked, option);
    if (where === null) loose.push(choice);
    else if (card !== null) cards.set(card.instance, [...(cards.get(card.instance) ?? []), choice]);
    else if (typeof option.card === "string") stranded = true;
    else loose.push(choice);
  }
  // A kind of its own, or more than two buttons: one button opens the sheet of every option.
  const bySheet = where === null || where === "base" || stranded || loose.length > 2;
  if (bySheet) {
    const keep = asked.kind === "build" ? loose.filter(({ option }) => option === "skip") : [];
    return {
      asked,
      line,
      hint: where !== null && cards.size === 0 ? "Choose from the list" : hint,
      cards,
      where,
      loose: keep,
      opens: "decision",
      seats: asked.kind === "steal_module" ? othersOf(view, offers) : [],
      autoOpen:
        (where === null && asked.kind !== "build") ||
        asked.kind === "exchange_station" ||
        (asked.kind === "steal_module" && stranded),
    };
  }
  return {
    asked,
    line,
    hint,
    cards,
    where,
    loose,
    opens: where === "supply" ? "supply" : null,
    seats: [],
    autoOpen: false,
  };
}

/**
 * The decision sheet's groups. A main action's boxes under the name of their card, a Build's
 * places under the name of their Module, options with no card untitled; any other kind is one
 * list in the engine's order.
 */
export function optionGroups(
  view: GameView,
  asked: Asked,
): readonly { readonly title: string | null; readonly choices: readonly Choice[] }[] {
  if (asked.kind !== "main_action" && asked.kind !== "build") {
    return [{ title: null, choices: asked.options.map((option) => choiceOf(view, asked, option)) }];
  }
  return [...byCard(view, asked)].map(([card, options]) => ({
    title: card === null ? null : cardName(card.cardId),
    choices: options.map((option) => choiceOf(view, asked, option)),
  }));
}
