// The phone table's interface state (architecture, Phone table). It is local
// to the table and never reaches the server.

import type { GameView } from "../../protocol/messages.ts";

/** How the Base is drawn: its scale over the fitted size, and its centre's offset in pixels. */
export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export const FIT: Camera = { scale: 1, x: 0, y: 0 };

/** A group of cards the reader turns through. */
export type Group =
  | { readonly kind: "hand" }
  | { readonly kind: "supply" }
  | { readonly kind: "discard" }
  | { readonly kind: "base"; readonly seat: number }
  /** Another player's hand as it was when you looked at it. */
  | { readonly kind: "seen"; readonly seat: number; readonly cards: readonly GroupCard[] }
  /** Cards named outside the table's groups, as by a line of the Log. Nothing answers from it. */
  | { readonly kind: "named"; readonly from: string; readonly cards: readonly GroupCard[] };

export type SheetName = "supply" | "discard" | "log" | "more" | "decision" | "seen" | "result";

/** The reader holds its card by instance, never by its place in a list. */
export interface Reading {
  readonly group: Group;
  readonly instance: string;
}

export interface Ui {
  /** The seat whose Base is on the stage. */
  readonly shown: number;
  readonly camera: Camera;
  readonly sheet: SheetName | null;
  /** The sheet opened by itself, not by a tap: it takes no touch at first (concept, rule 6). */
  readonly alone: boolean;
  /** The reader lies over the table and over any sheet. */
  readonly reader: Reading | null;
}

export type UiAction =
  | { readonly type: "show"; readonly seat: number }
  | { readonly type: "turn"; readonly by: 1 | -1; readonly order: readonly number[] }
  | { readonly type: "camera"; readonly camera: Camera }
  | { readonly type: "fit" }
  /** `alone`: the table opens the sheet by itself. */
  | { readonly type: "sheet"; readonly sheet: SheetName | null; readonly alone?: true }
  | { readonly type: "read"; readonly group: Group; readonly instance: string }
  | { readonly type: "close-reader" };

/** The table may move by itself only this long after the last touch (concept, rule 6). */
export const REST_MS = 600;

/** What the fingers did last, for rule 6. */
export interface Touches {
  /** How many are on the screen. */
  readonly fingers: number;
  /** Milliseconds since the last one came down or lifted. */
  readonly since: number;
  /** The last one to come down pressed the button that sent your choice. */
  readonly sent: boolean;
}

/**
 * Rule 6: whether the table may change the Base in view or open a decision's sheet by itself. No
 * finger is down, no sheet or reader is open, and the last touch is old enough or was the press
 * that sent your own choice: what comes then is the answer you wait for. This is the one place
 * of that exception; without `|| touches.sent` a decision that follows your own waits in the prompt.
 */
export function atRest(ui: Ui, touches: Touches): boolean {
  if (touches.fingers > 0 || ui.sheet !== null || ui.reader !== null) return false;
  return touches.since >= REST_MS || touches.sent;
}

/** A camera this close to the fitted scale is the fit. */
const FITTED = 1.05;

/** The seats in tab order: you first, then the seats after you in turn order. */
export function seatOrder(seats: number, you: number | null): number[] {
  const first = you ?? 0;
  return Array.from({ length: seats }, (_, step) => (first + step) % seats);
}

export function initialUi(you: number | null): Ui {
  return { shown: you ?? 0, camera: FIT, sheet: null, alone: false, reader: null };
}

export function uiReducer(ui: Ui, action: UiAction): Ui {
  switch (action.type) {
    case "show":
      return { ...ui, shown: action.seat, camera: FIT };
    case "turn": {
      if (ui.camera !== FIT) return ui;
      const next = action.order[action.order.indexOf(ui.shown) + action.by];
      return next === undefined ? ui : { ...ui, shown: next, camera: FIT };
    }
    case "camera":
      return { ...ui, camera: action.camera.scale < FITTED ? FIT : action.camera };
    case "fit":
      return { ...ui, camera: FIT };
    case "sheet":
      return { ...ui, sheet: action.sheet, alone: action.alone ?? false };
    case "read":
      return { ...ui, reader: { group: action.group, instance: action.instance } };
    case "close-reader":
      return { ...ui, reader: null };
  }
}

export interface GroupCard {
  readonly instance: string;
  readonly cardId: string;
}

/** The cards of a group in the order the reader turns through them; a Base's are upright. */
export function groupCards(view: GameView, group: Group): readonly GroupCard[] {
  const pick = ({ instance, cardId }: GroupCard): GroupCard => ({ instance, cardId });
  switch (group.kind) {
    case "hand":
      return view.hand.map(pick);
    case "supply":
      return view.supply.map(pick);
    case "discard":
      return view.discard.map(pick).reverse();
    case "base": {
      const base = view.players[group.seat]?.base;
      return base === undefined ? [] : [base.station, ...base.modules].map(pick);
    }
    case "seen":
    case "named":
      return group.cards;
  }
}

function nameOf(view: GameView, seat: number): string {
  return view.players[seat]?.name ?? "A player";
}

/** The other face of a Station that this view may know, or null. */
export function stationBack({
  side,
  named,
}: GameView["players"][number]["base"]["station"]): string | null {
  return side === "named" ? "stn-terran-outpost" : named;
}

/** The name of a group, as the reader's header shows it. */
export function groupLabel(view: GameView, group: Group): string {
  switch (group.kind) {
    case "hand":
      return "Your hand";
    case "supply":
      return "Supply";
    case "discard":
      return "Discard";
    case "base":
      return group.seat === view.you ? "Your Base" : `${nameOf(view, group.seat)}’s Base`;
    case "seen":
      return `${nameOf(view, group.seat)}’s hand`;
    case "named":
      return group.from;
  }
}

/** The group a card lies in now, or null when this view cannot see it. */
export function whereIs(view: GameView, instance: string): Group | null {
  const groups: Group[] = [
    { kind: "hand" },
    { kind: "supply" },
    { kind: "discard" },
    ...view.players.map(({ seat }): Group => ({ kind: "base", seat })),
  ];
  const found = groups.find((group) =>
    groupCards(view, group).some((card) => card.instance === instance),
  );
  return found ?? null;
}
