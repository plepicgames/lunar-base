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
  | { readonly kind: "base"; readonly seat: number };

export type SheetName = "supply" | "discard" | "decision";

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
  /** The reader lies over the table and over any sheet. */
  readonly reader: Reading | null;
}

export type UiAction =
  | { readonly type: "show"; readonly seat: number }
  | { readonly type: "turn"; readonly by: 1 | -1; readonly order: readonly number[] }
  | { readonly type: "camera"; readonly camera: Camera }
  | { readonly type: "fit" }
  | { readonly type: "sheet"; readonly sheet: SheetName | null }
  | { readonly type: "read"; readonly group: Group; readonly instance: string }
  | { readonly type: "close-reader" };

/** The table may move by itself only this long after the last touch (concept, rule 6). */
export const REST_MS = 600;

/**
 * Whether the table may change the Base in view or open a sheet by itself: no
 * finger is down, no sheet or reader is open, and the last touch is old enough.
 */
export function atRest(ui: Ui, fingers: number, sinceTouch: number): boolean {
  return fingers === 0 && ui.sheet === null && ui.reader === null && sinceTouch >= REST_MS;
}

/** A camera this close to the fitted scale is the fit. */
const FITTED = 1.05;

/** The seats in tab order: you first, then the seats after you in turn order. */
export function seatOrder(seats: number, you: number | null): number[] {
  const first = you ?? 0;
  return Array.from({ length: seats }, (_, step) => (first + step) % seats);
}

export function initialUi(you: number | null): Ui {
  return { shown: you ?? 0, camera: FIT, sheet: null, reader: null };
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
      return { ...ui, sheet: action.sheet };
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
  }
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
      return group.seat === view.you
        ? "Your Base"
        : `${view.players[group.seat]?.name ?? "A player"}’s Base`;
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
