import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useRef } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ZoomCard } from "./Zoom.tsx";
import { ZoomHost, useZoomView } from "./ZoomHost.tsx";
import { useModalFocus } from "./modal-focus.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const card = (name: string) => screen.getByRole("button", { name });
const zoomOf = (name: string) => screen.queryByRole("dialog", { name });

function hover(name: string) {
  fireEvent.pointerEnter(card(name), { pointerType: "mouse" });
  act(() => {
    vi.advanceTimersByTime(500);
  });
}

function pressSpace(name: string) {
  card(name).focus();
  fireEvent.keyDown(card(name), { key: " " });
}

function Pressed({ onClose }: { readonly onClose: () => void }) {
  useZoomView({ cardId: "mod-space-elevator", by: "press" }, onClose);
  return null;
}

function Dialog({ onEscape }: { readonly onEscape: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref, { onEscape });
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label="Table dialog">
      <ZoomCard cardId="mod-depot" width={90} />
    </div>
  );
}

const twoCards = (
  <>
    <ZoomCard cardId="mod-depot" width={90} />
    <ZoomCard cardId="mod-space-elevator" width={90} />
  </>
);

describe("ZoomHost", () => {
  test("draws the view as a child of the body, outside the pane of its card", () => {
    render(
      <section aria-label="Pane">
        <ZoomCard cardId="mod-depot" width={90} />
      </section>,
      { wrapper: ZoomHost },
    );
    pressSpace("Depot");
    expect(zoomOf("Depot")?.parentElement).toBe(document.body);
  });

  test("shows one view at a time: the next hovered card takes it over", () => {
    render(twoCards, { wrapper: ZoomHost });
    hover("Depot");
    expect(zoomOf("Depot")).not.toBeNull();
    hover("Space Elevator");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(zoomOf("Space Elevator")).not.toBeNull();
    fireEvent.pointerLeave(card("Depot"), { pointerType: "mouse" });
    expect(zoomOf("Space Elevator"), "the card that lost the view cannot close it").not.toBeNull();
  });

  test("a hover does not take the view from the keyboard", () => {
    render(twoCards, { wrapper: ZoomHost });
    pressSpace("Depot");
    hover("Space Elevator");
    expect(zoomOf("Depot")).not.toBeNull();
    expect(zoomOf("Space Elevator")).toBeNull();
  });

  test("Escape closes a hovered view and gives the focus to its card", () => {
    render(twoCards, { wrapper: ZoomHost });
    hover("Depot");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(card("Depot"));
  });

  test("Escape over another dialog closes the view and then the dialog", () => {
    const onEscape = vi.fn();
    render(<Dialog onEscape={onEscape} />, { wrapper: ZoomHost });
    hover("Depot");
    fireEvent.keyDown(card("Depot"), { key: "Escape" });
    expect(zoomOf("Depot")).toBeNull();
    expect(onEscape).not.toHaveBeenCalled();
    fireEvent.keyDown(card("Depot"), { key: "Escape" });
    expect(onEscape).toHaveBeenCalledOnce();
  });

  test("a dialog that opens under the view gets the focus when the view closes", () => {
    const table = (dialog: boolean) => (
      <>
        {twoCards}
        {dialog && <Dialog onEscape={vi.fn()} />}
      </>
    );
    const { rerender } = render(table(false), { wrapper: ZoomHost });
    pressSpace("Space Elevator");
    rerender(table(true));
    expect(zoomOf("Space Elevator")?.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(zoomOf("Space Elevator")).toBeNull();
    expect(zoomOf("Table dialog")?.contains(document.activeElement)).toBe(true);
  });

  test("the view goes with its card and follows a card that changes", () => {
    const { rerender } = render(<ZoomCard cardId="mod-depot" width={90} />, { wrapper: ZoomHost });
    pressSpace("Depot");
    rerender(<ZoomCard cardId="mod-space-elevator" width={90} />);
    expect(zoomOf("Space Elevator")?.contains(document.activeElement)).toBe(true);
    rerender(<p>No card</p>);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("the focus goes to the decision when the card is gone or cannot take it", () => {
    const table = (card: ReactNode) => (
      <>
        <section aria-label="Your decision">
          <button disabled>Confirm Stations</button>
          <button>Do not Build</button>
        </section>
        {card}
      </>
    );
    const depot = <ZoomCard cardId="mod-depot" width={90} />;
    const { rerender } = render(table(<fieldset>{depot}</fieldset>), { wrapper: ZoomHost });
    const next = screen.getByRole("button", { name: "Do not Build" });
    pressSpace("Depot");
    rerender(table(<fieldset disabled>{depot}</fieldset>));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.activeElement).toBe(next);

    rerender(table(<fieldset>{depot}</fieldset>));
    pressSpace("Depot");
    rerender(table(null));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(next);
  });

  test("a pressed view has a Close button that tells its owner", () => {
    const onClose = vi.fn();
    render(<Pressed onClose={onClose} />, { wrapper: ZoomHost });
    const view = screen.getByRole("dialog", { name: "Space Elevator" });
    expect(view.getAttribute("aria-modal")).toBe("true");
    fireEvent.click(within(view).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("a card outside a host says what is missing", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<ZoomCard cardId="mod-depot" width={90} />);
    expect(() => {
      pressSpace("Depot");
    }).toThrow(/ZoomHost/);
    vi.restoreAllMocks();
  });
});

describe("the card at full width", () => {
  const enlarge = () => screen.queryByRole("button", { name: "Card at full width" });

  test("a press on the image of a phone's view switches it on and off", () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<Pressed onClose={vi.fn()} />, { wrapper: ZoomHost });
    expect(enlarge()?.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(enlarge() as HTMLElement);
    expect(enlarge()?.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(enlarge() as HTMLElement);
    expect(enlarge()?.getAttribute("aria-pressed")).toBe("false");
  });

  test("a wide window has no such switch", () => {
    render(<Pressed onClose={vi.fn()} />, { wrapper: ZoomHost });
    expect(enlarge()).toBeNull();
  });
});

describe("an action that comes to an open view", () => {
  const LABEL = "Resell Depot";

  /** The card opened by a touch, its view read for a while; `draw` is an update of the table. */
  function openCard(first?: { decision: string; label: string }) {
    const onPress = vi.fn();
    const table = (asked?: { decision: string; label: string }) => (
      <ZoomHost decision={asked?.decision}>
        <ZoomCard
          cardId="mod-depot"
          width={90}
          actionLabel={asked?.label}
          onPress={asked && onPress}
        />
      </ZoomHost>
    );
    const { rerender } = render(table(first));
    const trigger = screen.getByRole("button");
    fireEvent.pointerDown(trigger, { pointerType: "touch" });
    fireEvent.pointerUp(trigger, { pointerType: "touch" });
    fireEvent.click(trigger, { detail: 1 });
    wait(1000);
    return {
      onPress,
      draw: (asked?: { decision: string; label: string }) => {
        rerender(table(asked));
      },
    };
  }

  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  };
  const button = (name: string) =>
    within(screen.getByRole("dialog", { name: "Depot" })).getByRole("button", { name });
  const down = (name: string) => fireEvent.pointerDown(button(name), { pointerType: "touch" });
  const click = (name: string) => fireEvent.click(button(name), { detail: 1 });

  test("takes no press for 400 ms, and then sends once", () => {
    const { onPress, draw } = openCard();
    draw({ decision: "d8", label: LABEL });
    wait(399);
    down(LABEL);
    click(LABEL);
    expect(onPress).not.toHaveBeenCalled();
    wait(1);
    down(LABEL);
    click(LABEL);
    expect(onPress).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test.each([
    ["another label", { decision: "d8", label: "Draft Depot" }],
    ["the same label for the next decision", { decision: "d9", label: LABEL }],
  ])("waits again when it becomes another one: %s", (_, next) => {
    const { onPress, draw } = openCard({ decision: "d8", label: LABEL });
    down(LABEL);
    draw(next);
    click(next.label);
    expect(onPress, "the press was meant for the one before").not.toHaveBeenCalled();
    down(next.label);
    click(next.label);
    expect(onPress, "a press right after the change").not.toHaveBeenCalled();
    wait(400);
    down(next.label);
    click(next.label);
    expect(onPress).toHaveBeenCalledOnce();
  });

  test("waits again when it went and came back", () => {
    const { onPress, draw } = openCard({ decision: "d8", label: LABEL });
    down(LABEL);
    draw();
    draw({ decision: "d8", label: LABEL });
    click(LABEL);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("does not wait again when the same one is drawn again", () => {
    const { onPress, draw } = openCard({ decision: "d8", label: LABEL });
    down(LABEL);
    draw({ decision: "d8", label: LABEL });
    click(LABEL);
    expect(onPress).toHaveBeenCalledOnce();
  });
});
