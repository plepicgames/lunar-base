// Where things are on a table. Both tables mark a card with `data-card`, a pile
// with `data-pile`, a player's panel with `data-seat` and the credits in it
// with `data-credits`; motion and moments
// find them by these names and never by a table's own markup.

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export const cardKey = (instance: string) => `card:${instance}`;
export const pileKey = (pile: string) => `pile:${pile}`;
export const seatKey = (seat: number) => `seat:${String(seat)}`;

export function boxOf(element: Element): Box {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
}

/** The credits of a seat: what its panel marks with `data-credits`, or else the panel. */
export const creditsKey = (seat: number) => `credits:${String(seat)}`;

/** The element a card, pile, seat or credits key names, as the table is now. */
export function locate(root: HTMLElement, key: string): Element | null {
  const [kind, id = ""] = key.split(/:(.*)/s);
  if (kind === "credits") {
    const panel = root.querySelector(`[data-seat="${CSS.escape(id)}"]`);
    return panel?.querySelector("[data-credits]") ?? panel;
  }
  const attribute = kind === "card" ? "data-card" : kind === "pile" ? "data-pile" : "data-seat";
  const found = root.querySelector(`[${attribute}="${CSS.escape(id)}"]`);
  // The phone table shows no Deck: its Supply, which holds the Deck too, stands in for it.
  return found ?? (key === pileKey("deck") ? root.querySelector('[data-pile="supply"]') : null);
}
