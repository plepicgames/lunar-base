import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { view } from "../testing/view-fixture.ts";
import { DiscardBody, Piles, SupplyBody } from "./CardGrid.tsx";
import { COVER_ARM_MS } from "./commit.ts";
import { Sheet } from "./Sheet.tsx";

afterEach(cleanup);

describe("the sheet", () => {
  function mount() {
    const onClose = vi.fn();
    const origin = render(<button type="button">Origin</button>);
    within(origin.container).getByRole("button").focus();
    const sheet = render(
      <Sheet
        name="supply"
        title="Supply"
        onClose={onClose}
        body={<button type="button">Inside</button>}
      />,
    );
    return { onClose, sheet, origin: within(origin.container).getByRole("button") };
  }

  test("is a dialog named by its title that takes the focus and gives it back", () => {
    const { sheet, origin } = mount();
    const dialog = screen.getByRole("dialog", { name: "Supply" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    sheet.unmount();
    expect(document.activeElement).toBe(origin);
  });

  test("closes by its Close button, a tap outside and Escape", () => {
    const { onClose } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    const outside = document.querySelector("[data-sheet-outside]");
    if (outside === null) throw new Error("no backdrop");
    fireEvent.click(outside);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  test("closes when its handle is dragged down, and not after a short drag", () => {
    const { onClose } = mount();
    const handle = document.querySelector("[data-sheet-handle]");
    if (handle === null) throw new Error("no handle");
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 330 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 330 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 420 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 420 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a drag down on the title closes it; a finger that slides off Close does not", () => {
    const { onClose } = mount();
    const drag = (target: Element) => {
      fireEvent.pointerDown(target, { pointerId: 1, clientY: 300 });
      fireEvent.pointerMove(target, { pointerId: 1, clientY: 420 });
      fireEvent.pointerUp(target, { pointerId: 1, clientY: 420 });
    };
    drag(screen.getByRole("button", { name: "Close" }));
    expect(onClose).not.toHaveBeenCalled();
    drag(screen.getByRole("heading", { name: "Supply" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("another content keeps the focus inside, and closing returns it to the first opener", () => {
    const origin = render(<button type="button">Origin</button>);
    const opener = within(origin.container).getByRole("button");
    opener.focus();
    const drawn = (name: string) => (
      <Sheet
        name={name}
        title={name}
        onClose={vi.fn()}
        body={<button key={name}>{name} 1</button>}
      />
    );
    const sheet = render(drawn("supply"));
    screen.getByRole("button", { name: "supply 1" }).focus();
    sheet.rerender(drawn("discard"));
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    sheet.unmount();
    expect(document.activeElement).toBe(opener);
  });

  test("a foot stays outside the body that scrolls", () => {
    render(
      <Sheet
        name="supply"
        title="Supply"
        onClose={vi.fn()}
        foot={<p>Deck 35</p>}
        body={<p>Cards</p>}
      />,
    );
    const foot = screen.getByText("Deck 35");
    expect(foot.closest('[role="dialog"]')).not.toBeNull();
    expect(screen.getByText("Cards").parentElement?.contains(foot)).toBe(false);
  });
});

describe("a sheet that opened by itself", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const layer = () => {
    const found = document.querySelector("[data-sheet-outside]")?.parentElement;
    if (found == null) throw new Error("no layer");
    return found;
  };
  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };

  test("gives its touches to the layer for 700 ms, and only then", () => {
    render(
      <Sheet name="choose" title="Choose" onClose={vi.fn()} settles="opened" body={<p>Cards</p>} />,
    );
    wait(COVER_ARM_MS - 1);
    expect(layer().dataset["settling"]).toBe("");
    wait(1);
    expect(layer().dataset["settling"]).toBeUndefined();
  });

  test("a finger that came down meanwhile and lifts after closes nothing", () => {
    const onClose = vi.fn();
    render(
      <Sheet name="choose" title="Choose" onClose={onClose} settles="opened" body={<p>Cards</p>} />,
    );
    wait(COVER_ARM_MS - 10);
    fireEvent.pointerDown(layer(), { pointerId: 1 });
    wait(50);
    fireEvent.click(screen.getByRole("button", { name: "Close" }), { detail: 1 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Close" }), { pointerId: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Close" }), { detail: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("one opened by a tap takes touches at once", () => {
    render(<Sheet name="choose" title="Choose" onClose={vi.fn()} body={<p>Cards</p>} />);
    expect(layer().dataset["settling"]).toBeUndefined();
  });
});

const supply = [
  { instance: "s1", cardId: "mod-oort-dome" },
  { instance: "s2", cardId: "agt-investor" },
];

describe("Supply", () => {
  test("every card with its name; a tap reads it; the piles with their counts", () => {
    const onRead = vi.fn();
    const onDiscard = vi.fn();
    const game = view({
      supply,
      deck: 35,
      discardCount: 2,
      discard: [
        { instance: "d1", cardId: "mod-rover-1" },
        { instance: "d2", cardId: "mod-rover-2" },
      ],
    });
    render(
      <>
        <SupplyBody view={game} onRead={onRead} />
        <Piles view={game} onDiscard={onDiscard} />
      </>,
    );
    const cards = within(screen.getByRole("list", { name: "Supply" })).getAllByRole("button");
    expect(cards.map((card) => card.textContent)).toEqual(["Oort Dome", "Investor"]);
    fireEvent.click(cards[1]);
    expect(onRead).toHaveBeenCalledWith("s2");
    expect(document.body.textContent).toContain("35 cards");
    fireEvent.click(screen.getByRole("button", { name: /^Discard, 2 cards/ }));
    expect(onDiscard).toHaveBeenCalled();
  });

  test("a card that answers your decision carries Pick, and a tap still only reads it", () => {
    const onRead = vi.fn();
    render(<SupplyBody view={view({ supply })} onRead={onRead} picks={new Set(["s2"])} />);
    const cards = within(screen.getByRole("list", { name: "Supply" })).getAllByRole("button");
    expect(cards[1]).toBe(
      screen.getByRole("button", { name: "Investor, Pick: answers your decision" }),
    );
    expect(cards[1].textContent).toContain("Pick");
    expect(cards[0].textContent).not.toContain("Pick");
    fireEvent.click(cards[1]);
    expect(onRead).toHaveBeenCalledWith("s2");
    expect(document.body.textContent).toContain("You confirm on the card");
  });
});

describe("Discard", () => {
  test("lists the pile from its top card down", () => {
    const onRead = vi.fn();
    const game = view({
      discardCount: 2,
      discard: [
        { instance: "d1", cardId: "mod-rover-1" },
        { instance: "d2", cardId: "mod-depot" },
      ],
    });
    render(<DiscardBody view={game} onRead={onRead} />);
    const cards = within(screen.getByRole("list", { name: "Discard" })).getAllByRole("button");
    expect(cards.map((card) => card.textContent)).toEqual(["Depot", "Rover"]);
    fireEvent.click(cards[0]);
    expect(onRead).toHaveBeenCalledWith("d2");
  });

  test("a hidden Discard shows a Deck back and no list", () => {
    render(<DiscardBody view={view({ discardCount: 7, discard: [] })} onRead={vi.fn()} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("img", { name: "Deck back" })).toBeDefined();
    expect(document.body.textContent).toContain("7 cards");
  });

  test("an empty Discard says so", () => {
    render(<DiscardBody view={view()} onRead={vi.fn()} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(document.body.textContent).toContain("The Discard is empty");
  });
});
