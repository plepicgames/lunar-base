import { describe, expect, test } from "vitest";
import { view } from "../testing/view-fixture.ts";
import {
  FIT,
  REST_MS,
  atRest,
  groupCards,
  groupLabel,
  initialUi,
  seatOrder,
  uiReducer,
  whereIs,
} from "./ui.ts";

describe("seatOrder", () => {
  test("you first, then the seats after you in turn order", () => {
    expect(seatOrder(4, 0)).toEqual([0, 1, 2, 3]);
    expect(seatOrder(4, 2)).toEqual([2, 3, 0, 1]);
  });

  test("an audience without a seat sees the seats in order", () => {
    expect(seatOrder(3, null)).toEqual([0, 1, 2]);
  });
});

describe("uiReducer", () => {
  const order = [2, 3, 0, 1];
  const start = initialUi(2);

  test("starts on your Base, fitted", () => {
    expect(start).toEqual({ shown: 2, camera: FIT, sheet: null, alone: false, reader: null });
  });

  test("show puts that seat's Base on the stage, fitted", () => {
    const zoomed = uiReducer(start, { type: "camera", camera: { scale: 2, x: 10, y: 0 } });
    expect(uiReducer(zoomed, { type: "show", seat: 0 })).toMatchObject({ shown: 0, camera: FIT });
  });

  test("turn goes to the next or the previous player in the tab order", () => {
    expect(uiReducer(start, { type: "turn", by: 1, order }).shown).toBe(3);
    const atZero = uiReducer(start, { type: "show", seat: 0 });
    expect(uiReducer(atZero, { type: "turn", by: -1, order }).shown).toBe(3);
  });

  test("turn stops at either end of the tabs", () => {
    expect(uiReducer(start, { type: "turn", by: -1, order })).toBe(start);
    const last = uiReducer(start, { type: "show", seat: 1 });
    expect(uiReducer(last, { type: "turn", by: 1, order })).toBe(last);
  });

  test("turn does nothing while zoomed", () => {
    const zoomed = uiReducer(start, { type: "camera", camera: { scale: 2, x: 0, y: 0 } });
    expect(uiReducer(zoomed, { type: "turn", by: 1, order })).toBe(zoomed);
  });

  test("a camera at the fitted scale is the fit", () => {
    const camera = uiReducer(start, { type: "camera", camera: { scale: 1.01, x: 30, y: 4 } });
    expect(camera.camera).toBe(FIT);
  });

  test("fit returns the fitted camera and keeps the Base", () => {
    const zoomed = uiReducer(start, { type: "camera", camera: { scale: 3, x: 50, y: -20 } });
    expect(uiReducer(zoomed, { type: "fit" })).toMatchObject({ shown: 2, camera: FIT });
  });
});

describe("the overlays", () => {
  const start = initialUi(0);

  test("start closed", () => {
    expect(start.sheet).toBeNull();
    expect(start.reader).toBeNull();
  });

  test("a sheet opens and closes, and another takes its place", () => {
    const supply = uiReducer(start, { type: "sheet", sheet: "supply" });
    expect(supply.sheet).toBe("supply");
    expect(uiReducer(supply, { type: "sheet", sheet: "discard" }).sheet).toBe("discard");
    expect(uiReducer(supply, { type: "sheet", sheet: null }).sheet).toBeNull();
  });

  test("the reader opens over a sheet on a card of a group, and closing it keeps the sheet", () => {
    const supply = uiReducer(start, { type: "sheet", sheet: "supply" });
    const reading = uiReducer(supply, {
      type: "read",
      group: { kind: "supply" },
      instance: "c7",
    });
    expect(reading.reader).toEqual({ group: { kind: "supply" }, instance: "c7" });
    expect(reading.sheet).toBe("supply");
    const closed = uiReducer(reading, { type: "close-reader" });
    expect(closed.reader).toBeNull();
    expect(closed.sheet).toBe("supply");
  });

  test("showing another Base keeps the overlays", () => {
    const reading = uiReducer(start, { type: "read", group: { kind: "hand" }, instance: "c1" });
    expect(uiReducer(reading, { type: "show", seat: 1 }).reader).toEqual(reading.reader);
  });
});

describe("groupCards", () => {
  const game = view({
    hand: [
      { instance: "h1", cardId: "mod-depot" },
      { instance: "h2", cardId: "agt-investor" },
    ],
    supply: [{ instance: "s1", cardId: "mod-oort-dome" }],
    discardCount: 2,
    discard: [
      { instance: "d1", cardId: "mod-rover-1" },
      { instance: "d2", cardId: "mod-rover-2" },
    ],
  });

  test("the hand and Supply in their order", () => {
    expect(groupCards(game, { kind: "hand" }).map(({ instance }) => instance)).toEqual([
      "h1",
      "h2",
    ]);
    expect(groupCards(game, { kind: "supply" }).map(({ instance }) => instance)).toEqual(["s1"]);
  });

  test("the Discard from its top card down", () => {
    expect(groupCards(game, { kind: "discard" }).map(({ instance }) => instance)).toEqual([
      "d2",
      "d1",
    ]);
  });

  test("a Base: its Station, then its Modules, all upright", () => {
    const cards = groupCards(game, { kind: "base", seat: 0 });
    expect(cards).toEqual([
      { instance: "station-0", cardId: "stn-terran-outpost" },
      { instance: "m-depot", cardId: "mod-depot" },
    ]);
  });

  test("a seat that is not in the game has no cards", () => {
    expect(groupCards(game, { kind: "base", seat: 5 })).toEqual([]);
  });
});

describe("groupLabel and whereIs", () => {
  const game = view({
    hand: [{ instance: "h1", cardId: "mod-depot" }],
    supply: [{ instance: "s1", cardId: "mod-oort-dome" }],
    discardCount: 1,
    discard: [{ instance: "d1", cardId: "mod-rover-1" }],
  });

  test("a group is named for the reader's header", () => {
    expect(groupLabel(game, { kind: "hand" })).toBe("Your hand");
    expect(groupLabel(game, { kind: "supply" })).toBe("Supply");
    expect(groupLabel(game, { kind: "discard" })).toBe("Discard");
    expect(groupLabel(game, { kind: "base", seat: 0 })).toBe("Your Base");
    expect(groupLabel(game, { kind: "base", seat: 1 })).toBe("Bea’s Base");
  });

  test("a card is found in the group it lies in now", () => {
    expect(whereIs(game, "h1")).toEqual({ kind: "hand" });
    expect(whereIs(game, "s1")).toEqual({ kind: "supply" });
    expect(whereIs(game, "d1")).toEqual({ kind: "discard" });
    expect(whereIs(game, "m-depot")).toEqual({ kind: "base", seat: 0 });
    expect(whereIs(game, "station-1")).toEqual({ kind: "base", seat: 1 });
    expect(whereIs(game, "gone")).toBeNull();
  });
});

describe("atRest", () => {
  const ui = initialUi(0);
  const calm = { fingers: 0, since: REST_MS, sent: false };
  test("the table may move by itself only when nothing touches it and nothing lies over it", () => {
    expect(atRest(ui, calm)).toBe(true);
    expect(atRest(ui, { ...calm, fingers: 1 })).toBe(false);
    expect(atRest(ui, { ...calm, since: REST_MS - 1 })).toBe(false);
    expect(atRest({ ...ui, sheet: "supply" }, calm)).toBe(false);
    const reader = { group: { kind: "hand" }, instance: "h1" } as const;
    expect(atRest({ ...ui, reader }, calm)).toBe(false);
  });

  test("the press that sent your own choice does not unsettle it, but a finger or a sheet does", () => {
    const pressed = { fingers: 0, since: 20, sent: true };
    expect(atRest(ui, pressed)).toBe(true);
    expect(atRest(ui, { ...pressed, fingers: 1 })).toBe(false);
    expect(atRest({ ...ui, sheet: "supply" }, pressed)).toBe(false);
  });
});
