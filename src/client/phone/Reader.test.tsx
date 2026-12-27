import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { player, view } from "../testing/view-fixture.ts";
import { Reader } from "./Reader.tsx";
import type { Reading } from "./ui.ts";

afterEach(cleanup);

const hand = [
  { instance: "h1", cardId: "mod-oort-dome" },
  { instance: "h2", cardId: "agt-investor" },
  { instance: "h3", cardId: "inf-quarantine" },
];

function mount(game: GameView, reading: Reading) {
  const onRead = vi.fn();
  const onClose = vi.fn();
  const result = render(
    <>
      <button type="button">Before</button>
      <Reader view={game} reading={reading} onRead={onRead} onClose={onClose} />
    </>,
  );
  const again = (next: GameView, nextReading = reading) => {
    result.rerender(
      <>
        <button type="button">Before</button>
        <Reader view={next} reading={nextReading} onRead={onRead} onClose={onClose} />
      </>,
    );
  };
  return { onRead, onClose, again };
}

const dialog = () => screen.getByRole("dialog");

describe("the reader", () => {
  test("opens on the card it was given, named in its header with the group and the type", () => {
    mount(view({ hand }), { group: { kind: "hand" }, instance: "h2" });
    expect(within(dialog()).getByRole("heading", { level: 2 }).textContent).toContain("Investor");
    expect(dialog().textContent).toContain("Your hand · Agent");
    expect(dialog().textContent).toContain("2 of 3");
    const current = dialog().querySelector('[aria-current="true"] img');
    expect(current?.getAttribute("src")).toContain("cards/w591/agt-investor.webp");
  });

  test("both Close buttons and Escape close it", () => {
    const { onClose } = mount(view({ hand }), { group: { kind: "hand" }, instance: "h1" });
    const closes = within(dialog()).getAllByRole("button", { name: "Close" });
    expect(closes).toHaveLength(2);
    for (const close of closes) fireEvent.click(close);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  test("the arrow keys ask for the next and the previous card of the group", () => {
    const { onRead } = mount(view({ hand }), { group: { kind: "hand" }, instance: "h2" });
    fireEvent.keyDown(dialog(), { key: "ArrowRight" });
    fireEvent.keyDown(dialog(), { key: "ArrowLeft" });
    expect(onRead.mock.calls).toEqual([["h3"], ["h1"]]);
  });

  test("the row of cards takes the focus after the header, and one card alone does not", () => {
    const { onRead, again } = mount(view({ hand }), { group: { kind: "hand" }, instance: "h2" });
    expect(document.activeElement).toBe(within(dialog()).getByRole("button", { name: "Text" }));
    const row = within(dialog()).getByRole("list", { name: "Your hand" });
    expect(row.tabIndex).toBe(0);
    row.focus();
    // Not also scrolled by the browser.
    expect(fireEvent.keyDown(row, { key: "ArrowRight" })).toBe(false);
    expect(onRead.mock.calls).toEqual([["h3"]]);
    again(view({ hand: hand.slice(1, 2) }));
    expect(row.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(row);
  });

  test("Text shows the name and the printed text as real text", () => {
    mount(view({ hand }), { group: { kind: "hand" }, instance: "h1" });
    const text = within(dialog()).getByRole("button", { name: "Text" });
    fireEvent.click(text);
    expect(text.getAttribute("aria-pressed")).toBe("true");
    const article = dialog().querySelector('[aria-current="true"] article');
    expect(article?.textContent).toContain("Oort Dome");
    expect(article?.textContent).toMatch(/Resells two cards/);
  });

  test("a Station shows its other side when this view may know it", () => {
    const named = view({
      players: [
        player(0, {
          base: {
            station: {
              instance: "st",
              cardId: "stn-terran-outpost",
              side: "terran_outpost",
              named: "stn-imbrium",
              revealed: false,
            },
            modules: [],
            orbs: { red: 0, blue: 0, yellow: 0, wild: 0 },
          },
        }),
        player(1),
      ],
    });
    mount(named, { group: { kind: "base", seat: 0 }, instance: "st" });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Other side" }));
    expect(within(dialog()).getByRole("heading", { level: 2 }).textContent).toContain("Imbrium");
    const current = dialog().querySelector('[aria-current="true"] img');
    expect(current?.getAttribute("src")).toContain("stn-imbrium");
  });

  test("a hidden Station has no other side to show", () => {
    mount(view(), { group: { kind: "base", seat: 1 }, instance: "station-1" });
    expect(within(dialog()).queryByRole("button", { name: "Other side" })).toBeNull();
  });

  test("an update that takes the card out of its group keeps it, with a note", () => {
    const game = view({ hand });
    const { again } = mount(game, { group: { kind: "hand" }, instance: "h2" });
    act(() => {
      again({
        ...game,
        hand: hand.filter(({ instance }) => instance !== "h2"),
        discardCount: 1,
        discard: [hand[1]],
      });
    });
    expect(within(dialog()).getByRole("heading", { level: 2 }).textContent).toContain("Investor");
    expect(dialog().textContent).toContain("This card is now in the Discard");
    const images = [...dialog().querySelectorAll("img")].map((image) => image.alt);
    expect(images).toEqual(["Investor"]);
  });

  test("a card that this view no longer sees is kept too", () => {
    const game = view({ hand });
    const { again } = mount(game, { group: { kind: "hand" }, instance: "h3" });
    act(() => {
      again({ ...game, hand: hand.slice(0, 2) });
    });
    expect(within(dialog()).getByRole("heading", { level: 2 }).textContent).toContain("Quarantine");
    expect(dialog().textContent).toContain("This card has left your hand");
  });

  describe("holds its list while a finger or the mouse is down", () => {
    const start = view({ hand });
    const fewer = { ...start, hand: hand.slice(1) };
    const setup = () => {
      vi.useFakeTimers();
      const { again } = mount(start, { group: { kind: "hand" }, instance: "h2" });
      const update = () => {
        act(() => {
          again(fewer);
        });
      };
      const settle = () => {
        act(() => {
          vi.advanceTimersByTime(200);
        });
      };
      return { cards: screen.getByRole("list"), update, settle };
    };
    const place = () => dialog().querySelector("[aria-live]")?.textContent;
    afterEach(() => {
      vi.useRealTimers();
    });

    test("the first of two fingers to lift lets nothing go", () => {
      const { cards, update, settle } = setup();
      fireEvent.touchStart(cards, { touches: [{}, {}] });
      update();
      fireEvent.touchEnd(cards, { touches: [{}] });
      settle();
      expect(place()).toContain("2 of 3");
      fireEvent.touchEnd(cards, { touches: [] });
      settle();
      expect(place()).toContain("1 of 2");
    });

    test("a mouse button let go outside the cards lets the list go", () => {
      const { cards, update, settle } = setup();
      fireEvent.pointerDown(cards, { pointerType: "mouse" });
      update();
      settle();
      expect(place()).toContain("2 of 3");
      fireEvent.pointerUp(document.body, { pointerType: "mouse" });
      settle();
      expect(place()).toContain("1 of 2");
    });
  });

  test("returns the focus to where it was when it closes", () => {
    const before = render(<button type="button">Origin</button>);
    const origin = within(before.container).getByRole("button");
    origin.focus();
    const reading = { group: { kind: "hand" }, instance: "h1" } as const;
    const shown = render(
      <Reader view={view({ hand })} reading={reading} onRead={vi.fn()} onClose={vi.fn()} />,
    );
    expect(document.activeElement).not.toBe(origin);
    shown.unmount();
    expect(document.activeElement).toBe(origin);
  });
});
