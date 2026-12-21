// What a pending decision asks of the phone table (architecture, Phone table,
// Decisions): the prompt's sentence, the cards that answer it and where they
// lie, the option of each card, and the options that name no card. A pure
// function of the view. Nothing here sends.

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";

type Pending = NonNullable<GameView["pending"]>;
export type Asked = Extract<Pending, { options: unknown }>;
export type Option = Asked["options"][number];

/** A button's worth of a decision: it sends `option` of `decision`, named by `label`. */
export interface Choice {
  readonly decision: string;
  readonly option: string;
  readonly label: string;
}

/** Where the cards that answer a decision lie, which the prompt points at. */
export type Where = "hand" | "supply" | "base";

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
  /** Whether the table may open the sheet by itself when it is at rest (concept, rule 6). */
  readonly autoOpen: boolean;
}

/** What each decision asks: the line for you, the words after another player's name, and how. */
const ASKS: Readonly<Record<string, readonly [string, string, string]>> = {
  main_action: [
    "Your turn: main action",
    "is choosing a main action",
    "Tap a glowing card on your Base",
  ],
  draft: ["Draft a card", "is drafting a card", "Pick a glowing card in Supply"],
  build: ["Build", "is building", "Module, place and turn"],
  agent: ["Play an Agent", "may play an Agent", "Tap a glowing Agent"],
  discard: ["Discard a card", "is discarding", "Tap a glowing card in your hand"],
  resell: ["Resell a card", "is reselling", "Pick a glowing card in Supply"],
  target: ["Choose a player", "is choosing a target", "One button for each player"],
  defence: ["Defend?", "is deciding on a defence", "An Agent action reaches you"],
  defer: ["Now or later", "is deciding when", "Resolve the Module's text now or later"],
  order: ["Choose the order", "is choosing an order", "Which effect resolves next"],
  choose_one: ["Choose one", "is choosing one", "One of the card's options"],
  flip: ["Flip Stations", "is flipping Stations", "Choose the Stations to Flip"],
  steal_module: ["Steal a Module", "is choosing a Module to steal", "Choose the Module to steal"],
  exchange_station: ["Exchange Stations", "is exchanging Stations", "Choose whose Station"],
};

/** The kinds whose cards answer from your hand, Supply or Base, sent from the reader. */
const CARD_WHERE: Readonly<Record<string, Where>> = {
  agent: "hand",
  discard: "hand",
  draft: "supply",
  resell: "supply",
  main_action: "base",
};

/** What the decision sheet is called, by kind. */
export function sheetTitle(kind: string): string {
  if (kind === "main_action") return "Choose a main action";
  return ASKS[kind]?.[0] ?? "Your decision";
}

/** The engine names players by seat; the table names them by name. */
export function withNames(text: string, players: GameView["players"]): string {
  return text.replace(/\bPlayer (\d)\b/g, (whole, seat: string) => {
    return players[Number(seat) - 1]?.name ?? whole;
  });
}

function choiceOf(view: GameView, asked: Asked, option: Option): Choice {
  return { decision: asked.id, option: option.id, label: withNames(option.label, view.players) };
}

function instancesOf(view: GameView, where: Where): ReadonlySet<string> {
  switch (where) {
    case "hand":
      return new Set(view.hand.map((card) => card.instance));
    case "supply":
      return new Set(view.supply.map((card) => card.instance));
    case "base": {
      const base = view.players.find((player) => player.seat === view.you)?.base;
      return new Set(
        base === undefined ? [] : [base.station, ...base.modules].map((c) => c.instance),
      );
    }
  }
}

/** The pending decision when it asks you, with its options, else null. */
export function yours(view: GameView): Asked | null {
  const { pending } = view;
  return pending !== null && "options" in pending && pending.seat === view.you ? pending : null;
}

export function decisionModel(view: GameView): DecisionModel {
  const { pending } = view;
  const asked = yours(view);
  const empty = new Map<string, readonly Choice[]>();
  if (asked === null) {
    let line: string;
    if (view.result !== null) line = "The game is over";
    else if (pending === null) line = "Waiting for the next decision";
    else {
      const who = view.players[pending.seat]?.name ?? `Seat ${String(pending.seat + 1)}`;
      line = `${who} ${ASKS[pending.kind]?.[1] ?? "is deciding"}`;
    }
    const none = { cards: empty, where: null, loose: [], opens: null, autoOpen: false };
    return { asked: null, line, hint: null, ...none };
  }
  const [line, , hint] = ASKS[asked.kind] ?? ["Your decision", "", "Choose one of the options"];
  const where = CARD_WHERE[asked.kind] ?? null;
  const cards = new Map<string, Choice[]>();
  const loose: Choice[] = [];
  let stranded = false;
  const shown = where === null ? new Set<string>() : instancesOf(view, where);
  for (const option of asked.options) {
    const { card } = option;
    if (where !== null && typeof card === "string") {
      if (shown.has(card))
        cards.set(card, [...(cards.get(card) ?? []), choiceOf(view, asked, option)]);
      else stranded = true;
    } else loose.push(choiceOf(view, asked, option));
  }
  // A kind of its own, or more than two buttons: one button opens the sheet of every option.
  const bySheet = where === null || stranded || loose.length > 2 || asked.kind === "main_action";
  if (bySheet) {
    const keep = asked.kind === "build" ? loose.filter(({ option }) => option === "skip") : [];
    return {
      asked,
      line,
      hint,
      cards,
      where,
      loose: keep,
      opens: "decision",
      autoOpen: where === null && asked.kind !== "build",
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
  const groups = new Map<string | null, Choice[]>();
  for (const option of asked.options) {
    const key = typeof option.card === "string" ? option.card : null;
    groups.set(key, [...(groups.get(key) ?? []), choiceOf(view, asked, option)]);
  }
  const named = (instance: string | null) => {
    if (instance === null) return null;
    const card = [
      ...view.hand,
      ...view.players.flatMap(({ base }) => [base.station, ...base.modules]),
    ].find((placed) => placed.instance === instance);
    return card === undefined ? null : cardName(card.cardId);
  };
  return [...groups].map(([instance, choices]) => ({ title: named(instance), choices }));
}
