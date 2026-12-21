import { describe, expect, test } from "vitest";
import {
  IDLE,
  clampCamera,
  follow,
  pointerCancel,
  pointerDown,
  pointerMove,
  pointerUp,
  reveal,
  type GestureState,
  type Point,
} from "./gestures.ts";

type Step =
  | readonly ["down", number, Point, number]
  | readonly ["move", number, Point]
  | readonly ["up", number, Point, number];

/** The effects of a run of pointer events, from rest, at the fitted size unless `zoomed`. */
function run(steps: readonly Step[], zoomed = false) {
  let state: GestureState = IDLE;
  const effects = [];
  for (const step of steps) {
    const [next, effect] =
      step[0] === "down"
        ? pointerDown(state, step[1], step[2], step[3], zoomed)
        : step[0] === "move"
          ? pointerMove(state, step[1], step[2])
          : pointerUp(state, step[1], step[2], step[3]);
    state = next;
    if (effect.kind !== "none") effects.push(effect);
  }
  return { state, effects };
}

const at = (x: number, y = 0): Point => ({ x, y });

describe("one finger at the fitted size", () => {
  test("a short press that hardly moves is a tap", () => {
    const { effects, state } = run([
      ["down", 1, at(5), 0],
      ["move", 1, at(9)],
      ["up", 1, at(9), 300],
    ]);
    expect(effects).toEqual([{ kind: "tap", at: at(5) }]);
    expect(state).toEqual(IDLE);
  });

  test("a press longer than 500 ms is no tap", () => {
    expect(
      run([
        ["down", 1, at(5), 0],
        ["up", 1, at(5), 600],
      ]).effects,
    ).toEqual([]);
  });

  test("a sideways drag slides and turns after 60 px; left is the next player", () => {
    const { effects } = run([
      ["down", 1, at(100), 0],
      ["move", 1, at(80)],
      ["move", 1, at(30)],
      ["up", 1, at(30), 400],
    ]);
    expect(effects).toEqual([
      { kind: "slide", dx: -20 },
      { kind: "slide", dx: -70 },
      { kind: "turn", by: 1 },
    ]);
    expect(
      run([
        ["down", 1, at(0), 0],
        ["move", 1, at(70)],
        ["up", 1, at(70), 400],
      ]).effects,
    ).toContainEqual({
      kind: "turn",
      by: -1,
    });
  });

  test("a sideways drag under 60 px settles back and turns nothing", () => {
    const { effects } = run([
      ["down", 1, at(0), 0],
      ["move", 1, at(-40)],
      ["up", 1, at(-40), 400],
    ]);
    expect(effects).toEqual([{ kind: "slide", dx: -40 }, { kind: "settle" }]);
  });

  test("an up and down drag neither turns nor taps", () => {
    const { effects } = run([
      ["down", 1, at(0, 0), 0],
      ["move", 1, at(5, 80)],
      ["up", 1, at(5, 80), 200],
    ]);
    expect(effects).toEqual([{ kind: "end" }]);
  });
});

describe("zoomed", () => {
  test("one finger pans and never turns", () => {
    const { effects } = run(
      [
        ["down", 1, at(0), 0],
        ["move", 1, at(-30)],
        ["move", 1, at(-90)],
        ["up", 1, at(-90), 300],
      ],
      true,
    );
    expect(effects).toEqual([
      { kind: "move", before: [at(0)], after: [at(-30)] },
      { kind: "move", before: [at(-30)], after: [at(-90)] },
      { kind: "end" },
    ]);
  });
});

describe("two fingers", () => {
  test("pinch whatever the zoom, and end only when both lift", () => {
    const { effects } = run([
      ["down", 1, at(-10), 0],
      ["down", 2, at(10), 10],
      ["move", 2, at(30)],
      ["up", 1, at(-10), 300],
      ["move", 2, at(80)],
      ["up", 2, at(80), 320],
    ]);
    expect(effects).toEqual([
      { kind: "settle" },
      { kind: "move", before: [at(-10), at(10)], after: [at(-10), at(30)] },
      { kind: "end" },
    ]);
  });
});

test("a cancelled pointer ends the gesture without a tap or a turn", () => {
  let [state] = pointerDown(IDLE, 1, at(0), 0, false);
  [state] = pointerMove(state, 1, at(-100));
  const [after, effect] = pointerCancel(state, 1);
  expect(effect).toEqual({ kind: "settle" });
  expect(after).toEqual(IDLE);
});

describe("follow", () => {
  test("one finger moves the camera by its path", () => {
    expect(follow({ scale: 2, x: 0, y: 0 }, [at(0)], [at(15, -5)])).toEqual({
      scale: 2,
      x: 15,
      y: -5,
    });
  });

  test("two fingers spreading to twice the distance double the scale about their middle", () => {
    const camera = follow({ scale: 1, x: 0, y: 0 }, [at(10), at(30)], [at(0), at(40)]);
    expect(camera.scale).toBe(2);
    expect(camera.x).toBe(-20);
  });
});

describe("clampCamera", () => {
  const room = { width: 300, height: 400 };
  const base = { width: 240, height: 360 };

  test("the scale stays between the fit and three times it", () => {
    expect(clampCamera({ scale: 5, x: 0, y: 0 }, base, room).scale).toBe(3);
    expect(clampCamera({ scale: 0.5, x: 0, y: 0 }, base, room).scale).toBe(1);
  });

  test("the Base cannot be pushed out of the stage", () => {
    // At scale 2 the Base is 480 wide in a stage of 300: it may move 90 px plus a margin.
    const camera = clampCamera({ scale: 2, x: 1000, y: -1000 }, base, room);
    expect(camera.x).toBe(90 + 24);
    expect(camera.y).toBe(-(160 + 24));
  });

  test("while places are offered the scale keeps a least one, past three if it must", () => {
    expect(clampCamera({ scale: 1, x: 0, y: 0 }, base, room, 1.6).scale).toBe(1.6);
    expect(clampCamera({ scale: 9, x: 0, y: 0 }, base, room, 1.6).scale).toBe(3);
    expect(clampCamera({ scale: 1, x: 0, y: 0 }, base, room, 4).scale).toBe(4);
  });
});

describe("reveal", () => {
  test("moves only as far as the stretch needs to be in view", () => {
    expect(reveal(10, -50, 50, 100)).toBe(10);
    expect(reveal(0, -180, -132, 100)).toBe(80);
    expect(reveal(0, 132, 180, 100)).toBe(-80);
    expect(reveal(-80, -180, -132, 100)).toBe(80);
  });
});

describe("a finger the browser never lifted", () => {
  test("a first finger down again forgets it: a tap, not a pinch", () => {
    const [phantom] = pointerDown(IDLE, 1, at(0), 0, false);
    const [state, effect] = pointerDown(phantom, 2, at(5), 1000, false, true);
    expect(state.mode).toBe("press");
    expect([...state.fingers.keys()]).toEqual([2]);
    expect(effect).toEqual({ kind: "settle" });
    const [rest, tap] = pointerUp(state, 2, at(5), 1100);
    expect(rest).toBe(IDLE);
    expect(tap).toEqual({ kind: "tap", at: at(5) });
  });

  test("a second finger that is not the first still pinches", () => {
    const [one] = pointerDown(IDLE, 1, at(0), 0, false);
    const [two] = pointerDown(one, 2, at(50), 10, false, false);
    expect(two.mode).toBe("pinch");
  });
});
