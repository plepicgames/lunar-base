// Which pane of the phone table a decision points at, and which tabs carry a
// mark (decision 0012). The hand and the decision bar are always on screen, so
// an option that is a button there names no pane.

import type { GameView } from "../../protocol/messages.ts";
import { BUILD } from "./build/Build.tsx";
import { optionCard, strandedOptions, yourDecision } from "./card-options.ts";
import { MAIN_ACTION, boxCards, type Asked } from "./Decisions.tsx";

/** In the order of the tabs. */
export const PANES = ["base", "supply", "players", "log", "menu"] as const;
export type Pane = (typeof PANES)[number];

function panesOf(view: GameView, kind: string, option: Asked["options"][number]): readonly Pane[] {
  const card = optionCard(kind, option);
  if (card !== null) return view.supply.some(({ instance }) => instance === card) ? ["supply"] : [];
  switch (kind) {
    case BUILD:
      return typeof option.card === "string" ? ["base"] : [];
    case "steal_module":
      return ["base"];
    case "target":
    case "exchange_station":
      return typeof option.target === "number" ? ["players"] : [];
    case "flip":
      return Array.isArray(option.seats) ? ["players"] : [];
    default:
      return [];
  }
}

/** The panes that hold a control of your pending decision. */
export function panesWithOptions(view: GameView): ReadonlySet<Pane> {
  const asked = yourDecision(view);
  if (asked === null) return new Set();
  const stranded = strandedOptions(view);
  const held = asked.options.filter((option) => !stranded.has(option.id));
  const panes = new Set(held.flatMap((option) => panesOf(view, asked.kind, option)));
  // The Base pane shows one Base at a time; the others open from Players.
  const owners = new Set(held.map((option) => option.target));
  if (asked.kind === "steal_module" && owners.size > 1) panes.add("players");
  return panes;
}

/** The pane your pending decision brings into view, or null when it needs none. */
export function askedPane(view: GameView): Pane | null {
  const asked = yourDecision(view);
  if (asked === null) return null;
  // Its buttons are in the bar, and its boxes are on the cards of the Base.
  if (asked.kind === MAIN_ACTION) return boxCards(asked).size > 0 ? "base" : null;
  const held = panesWithOptions(view);
  return PANES.find((pane) => held.has(pane)) ?? null;
}
