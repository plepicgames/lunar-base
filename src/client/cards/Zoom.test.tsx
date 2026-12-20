import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ZoomCard } from "./Zoom.tsx";
import { ZoomHost } from "./ZoomHost.tsx";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const LABEL = "Draft Depot";

function showPlainCard() {
  render(<ZoomCard cardId="mod-depot" width={90} />, { wrapper: ZoomHost });
  return screen.getByRole("button", { name: "Depot" });
}

function showAnswer() {
  const onPress = vi.fn();
  render(<ZoomCard cardId="mod-depot" width={90} actionLabel={LABEL} onPress={onPress} />, {
    wrapper: ZoomHost,
  });
  return { card: screen.getByRole("button", { name: LABEL }), onPress };
}

const view = () => screen.getByRole("dialog", { name: "Depot" });
const noView = () => screen.queryByRole("dialog") === null;
const buttonsOfView = () =>
  within(view())
    .getAllByRole("button")
    .map((button) => button.textContent);

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

// The events a browser sends for each input, in its order.
function lift(card: HTMLElement) {
  fireEvent.pointerUp(card, { pointerType: "touch" });
  fireEvent.pointerLeave(card, { pointerType: "touch" });
}

function tap(element: HTMLElement) {
  fireEvent.pointerEnter(element, { pointerType: "touch" });
  fireEvent.pointerDown(element, { pointerType: "touch" });
  lift(element);
  fireEvent.click(element, { detail: 1 });
}

function hold(card: HTMLElement) {
  fireEvent.pointerEnter(card, { pointerType: "touch" });
  fireEvent.pointerDown(card, { pointerType: "touch" });
  wait(500);
}

function clickWithMouse(element: HTMLElement) {
  fireEvent.pointerEnter(element, { pointerType: "mouse" });
  fireEvent.pointerDown(element, { pointerType: "mouse" });
  fireEvent.pointerUp(element, { pointerType: "mouse" });
  fireEvent.click(element, { detail: 1 });
}

function pressEnter(element: HTMLElement) {
  element.focus();
  fireEvent.keyDown(element, { key: "Enter" });
  fireEvent.click(element, { detail: 0 });
}

describe("a card that answers no decision", () => {
  test("a tap opens a modal view with Close as its one button", () => {
    tap(showPlainCard());
    expect(view().getAttribute("aria-modal")).toBe("true");
    expect(buttonsOfView()).toEqual(["Close"]);
  });

  test("Close closes the view of a tap and gives the focus back to the card", () => {
    const card = showPlainCard();
    tap(card);
    tap(within(view()).getByRole("button", { name: "Close" }));
    expect(noView()).toBe(true);
    expect(document.activeElement).toBe(card);
  });

  test("Escape closes the view of a tap and gives the focus back to the card", () => {
    const card = showPlainCard();
    tap(card);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(noView()).toBe(true);
    expect(document.activeElement).toBe(card);
  });

  test("a touch held for half a second opens the view, and it stays when the finger lifts", () => {
    const card = showPlainCard();
    hold(card);
    expect(view().getAttribute("aria-modal")).toBe("true");
    lift(card);
    wait(1000);
    expect(buttonsOfView()).toEqual(["Close"]);
  });

  test("a touch that turns into a scroll opens nothing", () => {
    const card = showPlainCard();
    fireEvent.pointerDown(card, { pointerType: "touch" });
    wait(300);
    fireEvent.pointerCancel(card, { pointerType: "touch" });
    fireEvent.pointerLeave(card, { pointerType: "touch" });
    wait(1000);
    expect(noView()).toBe(true);
  });

  test("a held touch does not open the menu of the system, and a right click does", () => {
    const card = showPlainCard();
    fireEvent.pointerDown(card, { pointerType: "touch" });
    expect(fireEvent.contextMenu(card), "the event goes on").toBe(false);
    lift(card);
    fireEvent.pointerDown(card, { pointerType: "mouse" });
    expect(fireEvent.contextMenu(card)).toBe(true);
  });

  test("a mouse hover opens a view without buttons that follows the hover", () => {
    const card = showPlainCard();
    fireEvent.pointerEnter(card, { pointerType: "mouse" });
    wait(500);
    expect(view().getAttribute("aria-modal")).toBeNull();
    expect(within(view()).queryAllByRole("button")).toEqual([]);
    fireEvent.pointerLeave(card, { pointerType: "mouse" });
    expect(noView()).toBe(true);
  });

  test("a mouse click and Enter do nothing", () => {
    const card = showPlainCard();
    clickWithMouse(card);
    pressEnter(card);
    expect(noView()).toBe(true);
  });
});

describe("a card that answers a decision", () => {
  test("a tap sends nothing and opens the view with the label of the option", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    expect(buttonsOfView()).toEqual(["Close", LABEL]);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("the button of the view sends the option once and closes the view", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    wait(400);
    tap(within(view()).getByRole("button", { name: LABEL }));
    expect(onPress).toHaveBeenCalledOnce();
    expect(noView()).toBe(true);
  });

  test("a press on the button less than 400 ms after the view opened sends nothing", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    const send = within(view()).getByRole("button", { name: LABEL });
    wait(399);
    fireEvent.pointerDown(send, { pointerType: "touch" });
    wait(200);
    lift(send);
    fireEvent.click(send, { detail: 1 });
    expect(onPress, "it counts from where the press starts").not.toHaveBeenCalled();
    expect(noView()).toBe(false);
    tap(send);
    expect(onPress).toHaveBeenCalledOnce();
  });

  test("a click whose press did not start on the button sends nothing", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    wait(1000);
    fireEvent.click(within(view()).getByRole("button", { name: LABEL }), { detail: 1 });
    expect(onPress).not.toHaveBeenCalled();
    expect(noView()).toBe(false);
  });

  test("the keyboard need not wait", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    pressEnter(within(view()).getByRole("button", { name: LABEL }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  test("the focus is back on the card before the option is sent", () => {
    let focused: Element | null = null;
    render(
      <ZoomCard
        cardId="mod-depot"
        width={90}
        actionLabel={LABEL}
        onPress={() => {
          focused = document.activeElement;
        }}
      />,
      { wrapper: ZoomHost },
    );
    const card = screen.getByRole("button", { name: LABEL });
    tap(card);
    wait(400);
    tap(within(view()).getByRole("button", { name: LABEL }));
    expect(focused).toBe(card);
  });

  test("Close sends nothing", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    tap(within(view()).getByRole("button", { name: "Close" }));
    expect(onPress).not.toHaveBeenCalled();
  });

  test("a held touch opens the same view", () => {
    const { card, onPress } = showAnswer();
    hold(card);
    lift(card);
    expect(buttonsOfView()).toEqual(["Close", LABEL]);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("the click that ends a held touch presses nothing in the view under the finger", () => {
    const { card, onPress } = showAnswer();
    hold(card);
    lift(card);
    const send = within(view()).getByRole("button", { name: LABEL });
    fireEvent.click(send, { detail: 1 });
    expect(onPress).not.toHaveBeenCalled();
    expect(noView()).toBe(false);
    wait(400);
    tap(send);
    expect(onPress).toHaveBeenCalledOnce();
  });

  test("the keyboard works in a view that a held touch opened", () => {
    const { card, onPress } = showAnswer();
    hold(card);
    lift(card);
    pressEnter(within(view()).getByRole("button", { name: LABEL }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  test("a mouse click sends at once and opens nothing", () => {
    const { card, onPress } = showAnswer();
    clickWithMouse(card);
    expect(onPress).toHaveBeenCalledOnce();
    expect(noView()).toBe(true);
  });

  test("Enter sends at once, also after a touch", () => {
    const { card, onPress } = showAnswer();
    hold(card);
    lift(card);
    tap(within(view()).getByRole("button", { name: "Close" }));
    pressEnter(card);
    expect(onPress).toHaveBeenCalledOnce();
    expect(noView()).toBe(true);
  });

  test("the space bar opens the view as before, without buttons", () => {
    const { card, onPress } = showAnswer();
    card.focus();
    fireEvent.keyDown(card, { key: " " });
    expect(within(view()).queryAllByRole("button")).toEqual([]);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("the button goes when the card stops answering the decision", () => {
    const { rerender } = render(
      <ZoomCard cardId="mod-depot" width={90} actionLabel={LABEL} onPress={vi.fn()} />,
      { wrapper: ZoomHost },
    );
    tap(screen.getByRole("button", { name: LABEL }));
    rerender(<ZoomCard cardId="mod-depot" width={90} />);
    expect(buttonsOfView()).toEqual(["Close"]);
  });
});

describe("a view opened by the space bar, and a mouse", () => {
  const mouse = { pointerType: "mouse", clientX: 10, clientY: 10 };
  const openBySpace = (card: HTMLElement) => {
    card.focus();
    fireEvent.keyDown(card, { key: " " });
  };
  const isModal = () => view().getAttribute("aria-modal") === "true";

  test("a mouse that rests on the card or leaves it does not change the view", () => {
    const card = showPlainCard();
    openBySpace(card);
    fireEvent.pointerEnter(card, mouse);
    wait(500);
    expect(isModal()).toBe(true);
    fireEvent.pointerLeave(card, mouse);
    expect(isModal()).toBe(true);
  });

  test("the mouse that the view gives back to the card opens nothing until it has moved", () => {
    const card = showPlainCard();
    fireEvent.pointerEnter(card, mouse);
    wait(500);
    openBySpace(card);
    // The layer of the view lies over the card now.
    fireEvent.pointerLeave(card, mouse);
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerEnter(card, mouse);
    wait(500);
    expect(noView()).toBe(true);
    fireEvent.pointerLeave(card, { ...mouse, clientX: 90 });
    fireEvent.pointerEnter(card, mouse);
    wait(500);
    expect(noView()).toBe(false);
  });

  test("a press outside closes it, gives the focus back and presses nothing", () => {
    const { card, onPress } = showAnswer();
    openBySpace(card);
    clickWithMouse(view().previousElementSibling as HTMLElement);
    expect(noView()).toBe(true);
    expect(document.activeElement).toBe(card);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("a press outside the card", () => {
  const outside = () => view().previousElementSibling as HTMLElement;

  test("closes the view and gives the focus back to the card", () => {
    const { card, onPress } = showAnswer();
    tap(card);
    tap(outside());
    expect(noView()).toBe(true);
    expect(onPress).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(card);
  });

  test("the empty room of the view beside the card is outside it", () => {
    tap(showPlainCard());
    tap(view().querySelector("img")?.parentElement as HTMLElement);
    expect(noView()).toBe(true);
  });

  test("the image and the text are not", () => {
    tap(showPlainCard());
    tap(view().querySelector("img") as HTMLElement);
    tap(view().querySelector("p") as HTMLElement);
    expect(noView()).toBe(false);
  });

  test("a view that follows a hover has nothing around it", () => {
    fireEvent.pointerEnter(showPlainCard(), { pointerType: "mouse" });
    wait(500);
    expect(view().previousElementSibling?.childElementCount, "only the page").toBeGreaterThan(0);
  });
});
