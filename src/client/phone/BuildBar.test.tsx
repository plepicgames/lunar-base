import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { useBuild, type Build } from "../table/build/Build.tsx";
import type { Asked } from "../table/Decisions.tsx";
import { view } from "../testing/view-fixture.ts";
import { BuildBar } from "./BuildBar.tsx";
import { ARM_MS, CommitContext, useCommitter } from "./commit.ts";

// Row P4: the Build bar over `useBuild`. Only Confirm and Do not Build send; picking a Module,
// a place and a turn, and Back, only change the selection.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const placement = (x: number, y: number, q: 0 | 1 | 2 | 3, orbs: string[]) => ({
  id: `c-1:${String(x)},${String(y)},${String(q)}`,
  label: `Build Depot at ${String(x)},${String(y)}, pay 1`,
  card: "c-1",
  x,
  y,
  q,
  price: 1,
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
  ],
};

const game: GameView = view({ pending });

let latest: Build | null = null;

function Harness({ onDecide }: { readonly onDecide: (decision: string, option: string) => void }) {
  const committer = useCommitter(game, onDecide, false);
  const build = useBuild(game, pending, () => {});
  latest = build;
  return (
    <CommitContext value={committer}>
      {build !== null && (
        <BuildBar view={game} build={build} overflow={false} onRead={() => {}} onList={() => {}} />
      )}
    </CommitContext>
  );
}

function mount() {
  const onDecide = vi.fn();
  render(<Harness onDecide={onDecide} />);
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
    expect(status()).toContain("5 places");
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
    expect(status()).toContain("forms a red Orb and a blue Orb");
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
    arm();
    tap(button("Back"));
    expect(status()).toContain("Depot: tap a place");
    tap(button("Back"));
    expect(screen.queryByRole("status")).toBeNull();
    expect(latest?.selection.module).toBeNull();
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("Do not Build is in reach with a place chosen, and sends skip", () => {
    const onDecide = mount();
    pickModule();
    pickCell(0, 1);
    arm();
    tap(button("Do not Build"));
    expect(onDecide.mock.calls).toEqual([["d7", "skip"]]);
  });

  test("List opens the sheet of every option; the card opens the reader", () => {
    const onList = vi.fn();
    const onRead = vi.fn();
    function Listing() {
      const committer = useCommitter(game, vi.fn(), false);
      const build = useBuild(game, pending, () => {});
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
