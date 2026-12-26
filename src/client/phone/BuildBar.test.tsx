import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { useBuild, type Build } from "../table/build/Build.tsx";
import type { Asked } from "../table/card-options.ts";
import { view } from "../testing/view-fixture.ts";
import { BuildBar } from "./BuildBar.tsx";
import { useSending } from "../sending.ts";
import { ARM_MS, COVER_ARM_MS, CommitContext } from "./commit.ts";

// Row P4: the Build bar over `useBuild`. Only Confirm Build sends; picking a Module,
// a place and a turn, and Back, only change the selection.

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

const placement = (x: number, y: number, q: 0 | 1 | 2 | 3, orbs: string[], price = 1) => ({
  id: `c-1:${String(x)},${String(y)},${String(q)}`,
  label: `Build Depot at ${String(x)},${String(y)}, pay 1`,
  card: "c-1",
  x,
  y,
  q,
  price,
  orbs,
});

// Cell 0,1 is covered by the first two placements: the first from its top, the second from its
// bottom. Cell 3,3 by one.
const pending: Asked = {
  id: "d7",
  seat: 0,
  kind: "build",
  options: [
    { id: "skip", label: "Do not Build" },
    placement(0, 1, 0, ["yellow"]),
    placement(0, 0, 0, []),
    placement(3, 3, 1, ["red", "blue"]),
    placement(6, 6, 0, ["yellow", "red", "blue"], 12),
    placement(8, 8, 0, ["red", "red"]),
  ],
};

const game: GameView = view({ pending });

let latest: Build | null = null;

interface HarnessProps {
  readonly onDecide: (decision: string, option: string) => void;
  readonly away: boolean;
  readonly overflow: boolean;
}

function Harness({ onDecide, away, overflow }: HarnessProps) {
  const committer = {
    ...useSending(game, onDecide, false, null),
    sentBy: useRef<number | null>(null),
  };
  const build = useBuild(game, pending, () => {}, away);
  latest = build;
  return (
    <CommitContext value={committer}>
      {build !== null && (
        <BuildBar
          view={game}
          build={build}
          overflow={overflow}
          onRead={() => {}}
          onList={() => {}}
        />
      )}
    </CommitContext>
  );
}

function mount(away = false, overflow = false) {
  const onDecide = vi.fn();
  render(<Harness onDecide={onDecide} away={away} overflow={overflow} />);
  return onDecide;
}

const arm = () => {
  act(() => {
    vi.advanceTimersByTime(ARM_MS);
  });
};

/** A finger down and up on the button, as a person presses it. */
function tap(button: HTMLElement) {
  fireEvent.pointerDown(button, { pointerId: 1, clientX: 10, clientY: 10, isPrimary: true });
  fireEvent.pointerUp(button, { pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.click(button, { detail: 1, clientX: 10, clientY: 10 });
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const status = () => screen.getByRole("status").textContent;

function pickModule() {
  act(() => {
    latest?.modules.get("c-1")?.onPress();
  });
}

function pickCell(x: number, y: number) {
  act(() => {
    latest?.offer?.onCell(x, y);
  });
}

describe("BuildBar", () => {
  test("draws nothing until a Module is picked", () => {
    mount();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("a picked Module asks for a place; Confirm and Turn wait for one", () => {
    const onDecide = mount();
    pickModule();
    arm();
    expect(status()).toContain("Depot: tap a place");
    expect(status()).toContain("9 places");
    expect(button("Confirm Build")).toHaveProperty("disabled", true);
    expect(button(/^Turn/)).toHaveProperty("disabled", true);
    tap(button("Confirm Build"));
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a place shows the price, the Orbs and the turn; Turn goes to the next", () => {
    const onDecide = mount();
    pickModule();
    pickCell(0, 1);
    expect(status()).toContain("Depot here?");
    expect(status()).toContain("Price 1 Credit");
    expect(status()).toContain("forms a yellow Orb");
    expect(status()).toContain("turn 1 of 2");
    arm();
    tap(button(/^Turn/));
    expect(status()).toContain("forms no Orb");
    expect(status()).toContain("turn 2 of 2");
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("Confirm sends the engine's option for exactly that place and turn", () => {
    const onDecide = mount();
    pickModule();
    pickCell(0, 1);
    arm();
    tap(button(/^Turn/));
    arm();
    tap(button("Confirm Build"));
    expect(onDecide.mock.calls).toEqual([["d7", "c-1:0,0,0"]]);
  });

  test("Confirm waits 400 ms after the turn changes", () => {
    const onDecide = mount();
    pickModule();
    pickCell(3, 3);
    expect(status()).toContain("forms red and blue Orbs");
    expect(status()).toContain("turn 1 of 1");
    arm();
    expect(button(/^Turn/)).toHaveProperty("disabled", true);
    pickCell(0, 1);
    tap(button("Confirm Build"));
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    tap(button("Confirm Build"));
    expect(onDecide.mock.calls).toEqual([["d7", "c-1:0,1,0"]]);
  });

  test("Back steps back: from the turn to the places, from the places to the hand", () => {
    const onDecide = mount();
    pickModule();
    pickCell(0, 1);
    // A second tap on "Build this Module", which was where Back is now, undoes nothing.
    act(() => vi.advanceTimersByTime(COVER_ARM_MS - 1));
    tap(button("Back"));
    expect(status()).toContain("Depot here?");
    act(() => vi.advanceTimersByTime(1));
    tap(button("Back"));
    expect(status()).toContain("Depot: tap a place");
    tap(button("Back"));
    expect(screen.queryByRole("status")).toBeNull();
    expect(latest?.selection.module).toBeNull();
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("Confirm Build is the only button of the bar that sends", () => {
    mount();
    pickModule();
    pickCell(0, 1);
    const sending = screen.getAllByRole("button").filter((one) => "commit" in one.dataset);
    expect(sending.map((one) => one.textContent)).toEqual(["Confirm Build"]);
    expect(screen.queryByRole("button", { name: "Do not Build" })).toBeNull();
  });

  test("on another player's Base it says to return, and Confirm sends nothing", () => {
    const onDecide = mount(true);
    pickModule();
    pickCell(0, 1);
    arm();
    expect(status()).toContain("Depot: return to your Base");
    expect(status()).not.toContain("here?");
    expect(button("Confirm Build")).toHaveProperty("disabled", true);
    // Two turns cover the place, but the Module is out of view.
    expect(button(/^Turn/)).toHaveProperty("disabled", true);
    tap(button("Confirm Build"));
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("on another player's Base it says to return before a place is chosen too", () => {
    mount(true, true);
    pickModule();
    expect(status()).toContain("Depot: return to your Base");
    expect(status()).toContain("9 places on your Base");
    expect(status()).not.toMatch(/tap a place|drag/);
  });

  test("R turns the Module in view, and not one on a Base out of view", () => {
    mount();
    pickModule();
    pickCell(0, 1);
    fireEvent.keyDown(document.body, { key: "r" });
    expect(latest?.selection.option?.id).toBe("c-1:0,0,0");
    cleanup();

    mount(true);
    pickModule();
    pickCell(0, 1);
    fireEvent.keyDown(document.body, { key: "r" });
    expect(latest?.selection.option?.id).toBe("c-1:0,1,0");
  });

  test("three Orbs and a two-digit price are short parts", () => {
    mount();
    pickModule();
    pickCell(6, 6);
    const parts = [...screen.getByRole("status").querySelectorAll("span span")];
    expect(parts.map((part) => part.textContent)).toEqual([
      "Price 12 Credits · ",
      "forms yellow, red and blue Orbs · ",
      "turn 1 of 1",
    ]);
    pickCell(8, 8);
    expect(status()).toContain("forms 2 red Orbs");
  });

  test("List opens the sheet of every option; the card opens the reader", () => {
    const onList = vi.fn();
    const onRead = vi.fn();
    function Listing() {
      const committer = {
        ...useSending(game, vi.fn(), false, null),
        sentBy: useRef<number | null>(null),
      };
      const build = useBuild(game, pending, () => {}, false);
      latest = build;
      return (
        <CommitContext value={committer}>
          {build !== null && (
            <BuildBar view={game} build={build} overflow onRead={onRead} onList={onList} />
          )}
        </CommitContext>
      );
    }
    render(<Listing />);
    pickModule();
    expect(status()).toContain("drag the Base");
    tap(button("List…"));
    tap(button("Read Depot"));
    expect(onList).toHaveBeenCalledTimes(1);
    expect(onRead.mock.calls).toEqual([["c-1"]]);
  });
});
