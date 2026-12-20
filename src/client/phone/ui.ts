// The phone table's interface state (architecture, Phone table). It is local
// to the table and never reaches the server.

/** How the Base is drawn: its scale over the fitted size, and its centre's offset in pixels. */
export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export const FIT: Camera = { scale: 1, x: 0, y: 0 };

export interface Ui {
  /** The seat whose Base is on the stage. */
  readonly shown: number;
  readonly camera: Camera;
}

export type UiAction =
  | { readonly type: "show"; readonly seat: number }
  | { readonly type: "turn"; readonly by: 1 | -1; readonly order: readonly number[] }
  | { readonly type: "camera"; readonly camera: Camera }
  | { readonly type: "fit" };

/** A camera this close to the fitted scale is the fit. */
const FITTED = 1.05;

/** The seats in tab order: you first, then the seats after you in turn order. */
export function seatOrder(seats: number, you: number | null): number[] {
  const first = you ?? 0;
  return Array.from({ length: seats }, (_, step) => (first + step) % seats);
}

export function initialUi(you: number | null): Ui {
  return { shown: you ?? 0, camera: FIT };
}

export function uiReducer(ui: Ui, action: UiAction): Ui {
  switch (action.type) {
    case "show":
      return { shown: action.seat, camera: FIT };
    case "turn": {
      if (ui.camera !== FIT) return ui;
      const next = action.order[action.order.indexOf(ui.shown) + action.by];
      return next === undefined ? ui : { shown: next, camera: FIT };
    }
    case "camera":
      return { ...ui, camera: action.camera.scale < FITTED ? FIT : action.camera };
    case "fit":
      return { ...ui, camera: FIT };
  }
}
