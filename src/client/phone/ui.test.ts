import { describe, expect, test } from "vitest";
import { FIT, initialUi, seatOrder, uiReducer } from "./ui.ts";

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
    expect(start).toEqual({ shown: 2, camera: FIT });
  });

  test("show puts that seat's Base on the stage, fitted", () => {
    const zoomed = uiReducer(start, { type: "camera", camera: { scale: 2, x: 10, y: 0 } });
    expect(uiReducer(zoomed, { type: "show", seat: 0 })).toEqual({ shown: 0, camera: FIT });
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
    expect(uiReducer(zoomed, { type: "fit" })).toEqual({ shown: 2, camera: FIT });
  });
});
