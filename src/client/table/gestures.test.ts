import { describe, expect, test } from "vitest";
import { clampScale, follow, isDrag, shiftInto } from "./gestures.ts";

const at = (x: number, y: number) => ({ x, y });
const camera = { scale: 1, pan: at(0, 0) };

describe("a tap or a drag", () => {
  test("a press that moves less than 8 px is a tap", () => {
    expect(isDrag(at(100, 100), at(107.9, 100))).toBe(false);
    expect(isDrag(at(100, 100), at(105, 95))).toBe(false);
  });

  test("a press that moves 8 px or more, in any direction, is a drag", () => {
    expect(isDrag(at(100, 100), at(108, 100))).toBe(true);
    expect(isDrag(at(100, 100), at(94, 94))).toBe(true);
  });
});

describe("the scale", () => {
  test("stays between 0.15 and 3", () => {
    expect([0.01, 0.15, 1, 3, 9].map((scale) => clampScale(scale))).toEqual([0.15, 0.15, 1, 3, 3]);
  });
});

/** Where a point of the Base, given from its centre, is drawn. */
function drawn(point: { x: number; y: number }, { scale, pan }: typeof camera) {
  return at(pan.x + point.x * scale, pan.y + point.y * scale);
}

describe("following the fingers", () => {
  test("one finger pans and keeps the scale", () => {
    const moved = follow({ scale: 0.5, pan: at(5, 5) }, [at(10, 10)], [at(30, 0)]);
    expect(moved).toEqual({ scale: 0.5, pan: at(25, -5) });
  });

  test("two fingers twice as far apart double the scale", () => {
    const moved = follow(camera, [at(-50, 0), at(50, 0)], [at(-100, 0), at(100, 0)]);
    expect(moved).toEqual({ scale: 2, pan: at(0, 0) });
  });

  test("what lies between the fingers stays between them", () => {
    const start = { scale: 0.5, pan: at(20, -10) };
    const before = [at(40, 30), at(80, 30)];
    const after = [at(20, 60), at(100, 60)];
    const moved = follow(start, before, after);
    expect(moved.scale).toBe(1);
    // The card under the middle of the fingers, (60,30), as a point of the Base.
    const under = at((60 - 20) / 0.5, (30 + 10) / 0.5);
    expect(drawn(under, moved)).toEqual(at(60, 60));
  });

  test("a pinch past a limit stops at it and still keeps its middle", () => {
    const moved = follow(camera, [at(90, 0), at(110, 0)], [at(0, 0), at(200, 0)]);
    expect(moved.scale).toBe(3);
    expect(drawn(at(100, 0), moved)).toEqual(at(100, 0));
  });

  test("a pinch stops at the least scale it is given and still keeps its middle", () => {
    const moved = follow(camera, [at(0, 0), at(200, 0)], [at(90, 0), at(110, 0)], 0.5);
    expect(moved.scale).toBe(0.5);
    expect(drawn(at(100, 0), moved)).toEqual(at(100, 0));
  });

  test("two fingers on one spot give a scale that is a number", () => {
    const spot = [at(10, 10), at(10, 10)];
    expect(follow(camera, spot, spot)).toEqual(camera);
  });

  test("a third finger changes nothing", () => {
    const before = [at(-50, 0), at(50, 0), at(0, 80)];
    const after = [at(-50, 0), at(50, 0), at(0, 200)];
    expect(follow(camera, before, after)).toEqual(camera);
  });
});

describe("bringing a place into view", () => {
  const room = { left: 0, top: 0, right: 100, bottom: 100 };
  const box = (left: number, top: number, side = 44) => ({
    left,
    top,
    right: left + side,
    bottom: top + side,
  });

  test.each([
    ["inside stays", box(10, 10), at(0, 0)],
    ["past the left and the top", box(-20, -5), at(20, 5)],
    ["past the right and the bottom", box(80, 60), at(-24, -4)],
    ["larger than the room shows its left and top", box(20, 20, 200), at(-20, -20)],
  ])("a box %s", (_name, place, shift) => {
    expect(shiftInto(place, room)).toEqual(shift);
  });
});
