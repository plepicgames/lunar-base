import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ErrorMessage, GameView } from "../../protocol/messages.ts";
import { view } from "../testing/view-fixture.ts";
import { CommitButton } from "./CommitButton.tsx";
import { CLICK_MS } from "../settling.ts";
import { useSending } from "../sending.ts";
import { ARM_MS, CommitContext } from "./commit.ts";
import type { Choice } from "./decision-model.ts";
import { Sheet } from "./Sheet.tsx";

// Rules 1 to 5 of the concept's "A tap never sends by accident".

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom lays nothing out: every element is 100x40 at the top left.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 40));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const pending = (id: string): NonNullable<GameView["pending"]> => ({
  id,
  seat: 0,
  kind: "target",
  options: [
    { id: "1", label: "Bea" },
    { id: "2", label: "Cy" },
  ],
});

interface Props {
  readonly game: GameView;
  readonly choices: readonly Choice[];
  readonly onDecide: (decision: string, option: string) => void;
  readonly interrupted?: boolean;
  readonly refusal?: ErrorMessage | null;
  readonly onSent?: () => void;
  readonly inSheet?: boolean;
}

function Harness({
  game,
  choices,
  onDecide,
  interrupted = false,
  refusal = null,
  onSent,
  inSheet = false,
}: Props) {
  const committer = {
    ...useSending(game, onDecide, interrupted, refusal),
    sentBy: useRef<number | null>(null),
  };
  const buttons = choices.map((choice) => (
    <CommitButton key={`${choice.decision}:${choice.option}`} choice={choice} onSent={onSent}>
      {choice.label}
    </CommitButton>
  ));
  return (
    <CommitContext value={committer}>
      {inSheet ? (
        <Sheet name="decision" title="Choose" onClose={() => {}} body={buttons} />
      ) : (
        buttons
      )}
    </CommitContext>
  );
}

const bea = (decision = "d1"): Choice => ({ decision, option: "1", label: "Bea" });
const cy = (decision = "d1"): Choice => ({ decision, option: "2", label: "Cy" });

function mount(
  choices: readonly Choice[] = [bea(), cy()],
  game = view({ pending: pending("d1") }),
) {
  const onDecide = vi.fn();
  const onSent = vi.fn();
  const result = render(
    <Harness game={game} choices={choices} onDecide={onDecide} onSent={onSent} />,
  );
  const again = (
    next: GameView,
    nextChoices = choices,
    interrupted = false,
    refusal: ErrorMessage | null = null,
  ) => {
    result.rerender(
      <Harness
        game={next}
        choices={nextChoices}
        onDecide={onDecide}
        onSent={onSent}
        interrupted={interrupted}
        refusal={refusal}
      />,
    );
  };
  return { onDecide, onSent, again };
}

const arm = () => {
  act(() => {
    vi.advanceTimersByTime(ARM_MS);
  });
};

/** A finger down and up on the button, `moved` pixels apart. */
function tap(button: HTMLElement, moved = 0) {
  fireEvent.pointerDown(button, { pointerId: 1, clientX: 10, clientY: 10, isPrimary: true });
  if (moved > 0) fireEvent.pointerMove(button, { pointerId: 1, clientX: 10 + moved, clientY: 10 });
  fireEvent.pointerUp(button, { pointerId: 1, clientX: 10 + moved, clientY: 10 });
  fireEvent.click(button, { detail: 1, clientX: 10 + moved, clientY: 10 });
}

const button = (name: string) => screen.getByRole("button", { name });

describe("CommitButton", () => {
  test("an armed press sends its decision's option once, and says so", () => {
    const { onDecide, onSent } = mount();
    arm();
    tap(button("Cy"));
    expect(onDecide.mock.calls).toEqual([["d1", "2"]]);
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  test("a press within 400 ms of the button being drawn sends nothing (rule 3)", () => {
    const { onDecide } = mount();
    act(() => {
      vi.advanceTimersByTime(ARM_MS - 50);
    });
    expect(button("Bea").dataset["armed"]).toBeUndefined();
    tap(button("Bea"));
    fireEvent.click(button("Bea"));
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    expect(button("Bea").dataset["armed"]).toBe("");
  });

  test("a finger that came down before the button was armed sends nothing on its lift (rule 4)", () => {
    const { onDecide } = mount();
    fireEvent.pointerDown(button("Bea"), { pointerId: 1, clientX: 10, clientY: 10 });
    arm();
    fireEvent.pointerUp(button("Bea"), { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.click(button("Bea"), { detail: 1 });
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a finger that moved 10 px or more sends nothing (rule 4)", () => {
    const { onDecide } = mount();
    arm();
    tap(button("Bea"), 12);
    expect(onDecide).not.toHaveBeenCalled();
    tap(button("Bea"), 4);
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  test.each([
    [-4, 10],
    [104, 10],
    [10, -4],
    [10, 44],
  ])("a finger that came down outside the button, at %i,%i, sends nothing (rule 3)", (x, y) => {
    const { onDecide } = mount();
    arm();
    // As a browser corrects a near miss: the button gets the events, the raw point stays outside.
    fireEvent.pointerDown(button("Bea"), { pointerId: 1, clientX: x, clientY: y });
    fireEvent.pointerUp(button("Bea"), { pointerId: 1, clientX: x, clientY: y });
    fireEvent.click(button("Bea"), { detail: 1, clientX: x, clientY: y });
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a finger on a part that something covers sends nothing; on the rest it sends", () => {
    const { onDecide } = mount();
    arm();
    // A label lies over the lower half; the browser still hands the button the near miss.
    const found = (_: number, y: number) => (y > 20 ? document.body : button("Bea"));
    Object.assign(document, { elementFromPoint: found });
    try {
      for (const y of [30, 10]) {
        fireEvent.pointerDown(button("Bea"), { pointerId: 1, clientX: 10, clientY: y });
        fireEvent.pointerUp(button("Bea"), { pointerId: 1, clientX: 10, clientY: y });
        fireEvent.click(button("Bea"), { detail: 1, clientX: 10, clientY: y });
        expect(onDecide).toHaveBeenCalledTimes(y === 10 ? 1 : 0);
      }
    } finally {
      Reflect.deleteProperty(document, "elementFromPoint");
    }
  });

  test("a click with no finger down on the button sends nothing", () => {
    const { onDecide } = mount();
    arm();
    fireEvent.click(button("Bea"), { detail: 1 });
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a press that never got its click does not outlive its lift", () => {
    const { onDecide } = mount();
    arm();
    fireEvent.pointerDown(button("Bea"), { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(button("Bea"), { pointerId: 1, clientX: 10, clientY: 10 });
    act(() => {
      vi.advanceTimersByTime(CLICK_MS);
    });
    fireEvent.click(button("Bea"), { detail: 1, clientX: 10, clientY: 10 });
    expect(onDecide).not.toHaveBeenCalled();
    // The keyboard is not held back by the forgotten press.
    fireEvent.click(button("Bea"));
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  test("a finger that slides off the button and lifts elsewhere is forgotten", () => {
    const { onDecide } = mount();
    arm();
    fireEvent.pointerDown(button("Bea"), { pointerId: 1, clientX: 98, clientY: 10 });
    fireEvent.pointerUp(button("Bea"), { pointerId: 1, clientX: 104, clientY: 10 });
    fireEvent.click(button("Bea"), { detail: 1, clientX: 98, clientY: 10 });
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a mouse that leaves the button while pressed is forgotten; a touch leaves after its lift", () => {
    const { onDecide } = mount();
    arm();
    const at = { pointerId: 1, clientX: 10, clientY: 10 };
    fireEvent.pointerDown(button("Bea"), at);
    fireEvent.pointerOut(button("Bea"), { ...at, buttons: 1, relatedTarget: document.body });
    fireEvent.click(button("Bea"), { detail: 1, clientX: 10, clientY: 10 });
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.pointerDown(button("Bea"), at);
    fireEvent.pointerUp(button("Bea"), at);
    fireEvent.pointerOut(button("Bea"), { ...at, buttons: 0, relatedTarget: document.body });
    fireEvent.click(button("Bea"), { detail: 1, clientX: 10, clientY: 10 });
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  test("a press begun before the button waited anew is forgotten", () => {
    const { onDecide, again } = mount([bea()]);
    arm();
    fireEvent.pointerDown(button("Bea"), { pointerId: 1, clientX: 10, clientY: 10 });
    // It sends another option for a moment, then waits and is armed again under the finger.
    again(view({ pending: pending("d1") }), [cy()]);
    arm();
    fireEvent.pointerUp(button("Cy"), { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.click(button("Cy"), { detail: 1, clientX: 10, clientY: 10 });
    expect(onDecide).not.toHaveBeenCalled();
  });

  /** A click that says it comes from pointer 5, after pointer 4 pressed, `moved` pixels away. */
  const clickOfAnother = (moved: number) => {
    const at = { pointerId: 4, clientX: 10, clientY: 10 };
    fireEvent.pointerDown(button("Bea"), at);
    fireEvent.pointerUp(button("Bea"), at);
    const event = new MouseEvent("click", {
      bubbles: true,
      detail: 1,
      clientX: 10 + moved,
      clientY: 10,
    });
    Object.defineProperty(event, "pointerId", { value: 5 });
    fireEvent(button("Bea"), event);
  };

  test("a click that names another pointer at the same point sends: a browser may number it anew", () => {
    const { onDecide } = mount();
    arm();
    clickOfAnother(0);
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  test("a click 10 px or more from where the finger came down sends nothing", () => {
    const { onDecide } = mount();
    arm();
    clickOfAnother(10);
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("the keyboard presses an armed button", () => {
    const { onDecide } = mount();
    arm();
    fireEvent.click(button("Bea"));
    expect(onDecide.mock.calls).toEqual([["d1", "1"]]);
  });

  test("after one press every button is disabled: a second press sends nothing (rule 5)", () => {
    const { onDecide } = mount();
    arm();
    tap(button("Bea"));
    tap(button("Cy"));
    tap(button("Bea"));
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect((button("Cy") as HTMLButtonElement).disabled).toBe(true);
  });

  test("an update of the same decision does not let it be sent again", () => {
    const { onDecide, again } = mount();
    arm();
    tap(button("Bea"));
    again(view({ pending: pending("d1"), discardCount: 3 }));
    arm();
    tap(button("Cy"));
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  test("the next decision enables its own buttons", () => {
    const { onDecide, again } = mount();
    arm();
    tap(button("Bea"));
    again(view({ pending: pending("d2") }), [bea("d2")]);
    arm();
    tap(button("Bea"));
    expect(onDecide.mock.calls).toEqual([
      ["d1", "1"],
      ["d2", "1"],
    ]);
  });

  test("a button drawn for an older decision sends nothing (rule 2)", () => {
    const { onDecide, again } = mount([bea("d1")]);
    arm();
    again(view({ pending: pending("d2") }), [bea("d1")]);
    tap(button("Bea"));
    expect(onDecide).not.toHaveBeenCalled();
    expect((button("Bea") as HTMLButtonElement).disabled).toBe(true);
  });

  test("an option the decision does not hold sends nothing", () => {
    const { onDecide } = mount([{ decision: "d1", option: "9", label: "Nobody" }]);
    arm();
    tap(button("Nobody"));
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("while another player decides, no button sends", () => {
    const { onDecide } = mount([bea("d1")], view({ pending: { seat: 1, kind: "target" } }));
    arm();
    tap(button("Bea"));
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a lost connection enables the buttons again", () => {
    const { onDecide, again } = mount();
    arm();
    tap(button("Bea"));
    const game = view({ pending: pending("d1") });
    again(game, [bea(), cy()], true);
    again(game, [bea(), cy()], false);
    arm();
    tap(button("Bea"));
    expect(onDecide).toHaveBeenCalledTimes(2);
  });

  const refused = (code: ErrorMessage["code"]): ErrorMessage => ({
    type: "error",
    code,
    message: "No",
  });

  test("a refusal enables the buttons again, after their wait", () => {
    const { onDecide, again } = mount();
    const game = view({ pending: pending("d1") });
    arm();
    tap(button("Bea"));
    again(game, [bea(), cy()], false, refused("not_your_decision"));
    expect((button("Cy") as HTMLButtonElement).disabled).toBe(false);
    tap(button("Cy"));
    expect(onDecide).toHaveBeenCalledTimes(1);
    arm();
    tap(button("Cy"));
    expect(onDecide.mock.calls).toEqual([
      ["d1", "1"],
      ["d1", "2"],
    ]);
    // The same refusal, drawn again, enables nothing; a second one does.
    again(game, [bea(), cy()], false, null);
    expect((button("Bea") as HTMLButtonElement).disabled).toBe(true);
    again(game, [bea(), cy()], false, refused("not_your_decision"));
    expect((button("Bea") as HTMLButtonElement).disabled).toBe(false);
  });

  test("a stale refusal was of a decision now gone: the choice sent since stays sent", () => {
    const { onDecide, again } = mount([bea("d2")], view({ pending: pending("d2") }));
    arm();
    tap(button("Bea"));
    again(view({ pending: pending("d2") }), [bea("d2")], false, refused("stale_decision"));
    arm();
    tap(button("Bea"));
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  test("a press while the connection is down sends nothing; once it is back, one press sends", () => {
    const { onDecide, onSent, again } = mount();
    const game = view({ pending: pending("d1") });
    arm();
    again(game, [bea(), cy()], true);
    expect((button("Bea") as HTMLButtonElement).disabled).toBe(true);
    tap(button("Bea"));
    fireEvent.click(button("Bea"));
    expect(onDecide).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
    again(game, [bea(), cy()], false);
    // The button was disabled: it waits again before it takes a press.
    tap(button("Bea"));
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    tap(button("Bea"));
    tap(button("Cy"));
    expect(onDecide.mock.calls).toEqual([["d1", "1"]]);
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  test("a button that now sends another option waits again", () => {
    const { onDecide, again } = mount([bea()]);
    arm();
    again(view({ pending: pending("d1") }), [cy()]);
    tap(button("Cy"));
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    tap(button("Cy"));
    expect(onDecide).toHaveBeenCalledTimes(1);
  });
});

describe("a button in a sheet", () => {
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };

  test("waits 700 ms after the sheet opens, and again when a new decision fills it", () => {
    const onDecide = vi.fn();
    const drawn = (decision: string) => (
      <Harness
        game={view({ pending: pending(decision) })}
        choices={[bea(decision)]}
        onDecide={onDecide}
        inSheet
      />
    );
    const { rerender } = render(drawn("d1"));
    wait(650);
    expect(button("Bea").dataset["armed"]).toBeUndefined();
    tap(button("Bea"));
    wait(100);
    expect(button("Bea").dataset["armed"]).toBe("");
    rerender(drawn("d2"));
    wait(650);
    tap(button("Bea"));
    expect(onDecide).not.toHaveBeenCalled();
    wait(100);
    tap(button("Bea"));
    expect(onDecide.mock.calls).toEqual([["d2", "1"]]);
  });
});

describe("only CommitButton sends (rule 1)", () => {
  test("no other file of the phone calls send, and none is given onDecide", () => {
    const folder = join(process.cwd(), "src/client/phone");
    const naming = (what: RegExp) =>
      readdirSync(folder)
        .filter((name) => !/\.test\.tsx?$/.test(name))
        .filter((name) => what.test(readFileSync(join(folder, name), "utf8")));
    expect(naming(/\bsend\(/)).toEqual(["CommitButton.tsx"]);
    expect(naming(/onDecide/)).toEqual([]);
  });
});
