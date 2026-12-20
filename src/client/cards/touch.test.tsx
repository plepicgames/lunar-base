import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { HOLD_MS, ZoomCard } from "./Zoom.tsx";
import { ZoomHost } from "./ZoomHost.tsx";

// What e2e/mobile-touch.spec.ts cannot make Chromium do: the click of an older Safari, which has no
// `pointerType`, and a click that the browser moves to a button near the finger.

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const noView = () => screen.queryByRole("dialog") === null;

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function click(element: HTMLElement, pointerType?: string, detail = 1) {
  const event = createEvent.click(element, { detail });
  if (pointerType !== undefined)
    Object.defineProperty(event, "pointerType", { value: pointerType });
  fireEvent(element, event);
}

describe("a touch whose card is replaced", () => {
  const draw = () => {
    const onPress = vi.fn();
    const card = (id: string) => (
      <ZoomCard key={id} instance={id} cardId={id} width={90} actionLabel={id} onPress={onPress} />
    );
    const { rerender } = render(card("mod-depot"), { wrapper: ZoomHost });
    const replace = () => {
      rerender(card("mod-rover-1"));
      return screen.getByRole("button", { name: "mod-rover-1" });
    };
    return { pressed: screen.getByRole("button", { name: "mod-depot" }), replace, onPress };
  };

  test.each([
    ["without a pointerType", undefined],
    ["of a touch", "touch"],
  ])("a click %s on the new card does nothing", (_, pointerType) => {
    const { pressed, replace, onPress } = draw();
    fireEvent.pointerDown(pressed, { pointerType: "touch" });
    click(replace(), pointerType);
    expect(onPress).not.toHaveBeenCalled();
    expect(noView()).toBe(true);
  });

  test("a mouse click on the new card still sends", () => {
    const { pressed, replace, onPress } = draw();
    fireEvent.pointerDown(pressed, { pointerType: "touch" });
    click(replace(), "mouse");
    expect(onPress).toHaveBeenCalledOnce();
  });

  test.each([0, 1])("a click of no pointer on the new card still sends (detail %i)", (detail) => {
    const { pressed, replace, onPress } = draw();
    fireEvent.pointerDown(pressed, { pointerType: "touch" });
    click(replace(), "", detail);
    expect(onPress).toHaveBeenCalledOnce();
  });

  test("Enter on the new card still sends", () => {
    const { pressed, replace, onPress } = draw();
    fireEvent.pointerDown(pressed, { pointerType: "touch" });
    const card = replace();
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.click(card, { detail: 0 });
    expect(onPress).toHaveBeenCalledOnce();
  });
});

test("a touch held on a place that shows another card by then opens nothing", () => {
  vi.useFakeTimers();
  const { rerender } = render(<ZoomCard cardId="mod-depot" width={90} />, { wrapper: ZoomHost });
  fireEvent.pointerDown(screen.getByRole("button"), { pointerType: "touch" });
  rerender(<ZoomCard cardId="mod-rover-1" width={90} />);
  wait(2 * HOLD_MS);
  expect(noView()).toBe(true);
});

test("a touch on the button of an open card does not send what the button asks by then", () => {
  vi.useFakeTimers();
  const onPress = vi.fn();
  const card = (label: string) => (
    <ZoomCard cardId="mod-depot" width={90} actionLabel={label} onPress={onPress} />
  );
  const { rerender } = render(card("Draft Depot"), { wrapper: ZoomHost });
  const trigger = screen.getByRole("button");
  fireEvent.pointerDown(trigger, { pointerType: "touch" });
  click(trigger, "touch");
  wait(2 * HOLD_MS);
  const button = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
  fireEvent.pointerDown(button("Draft Depot"), { pointerType: "touch" });
  rerender(card("Resell Depot"));
  click(button("Resell Depot"), "touch");
  expect(onPress).not.toHaveBeenCalled();
  wait(400);
  fireEvent.pointerDown(button("Resell Depot"), { pointerType: "touch" });
  click(button("Resell Depot"), "touch");
  expect(onPress).toHaveBeenCalledOnce();
});

describe("a touch beside every control", () => {
  const draw = () => {
    render(
      <>
        <p>Text</p>
        <ZoomCard cardId="mod-depot" width={90} />
      </>,
      { wrapper: ZoomHost },
    );
    const card = screen.getByRole("button");
    card.getBoundingClientRect = () => new DOMRect(100, 100, 90, 180);
    return card;
  };

  test.each([
    ["within a finger of a card opens it", 80, false],
    ["further from it opens nothing", 70, true],
  ])("%s", (_, clientX, nothing) => {
    const card = draw();
    const at = { pointerType: "touch", clientX, clientY: 150 };
    fireEvent.pointerDown(screen.getByText("Text"), at);
    click(card, "touch");
    expect(noView()).toBe(nothing);
  });
});
