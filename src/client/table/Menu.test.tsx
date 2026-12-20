import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { view } from "../testing/view-fixture.ts";
import { Table } from "./Table.tsx";

/** The queries of `viewport.ts` that match in a window of each class. */
const MATCHES = {
  compact: [],
  short: ["(max-height: 500px)", "(min-width: 640px)"],
  medium: ["(min-width: 640px)"],
  wide: ["(min-width: 1024px)", "(min-width: 640px)"],
};

function windowOf(viewport: keyof typeof MATCHES): void {
  const matching: readonly string[] = MATCHES[viewport];
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matching.includes(query),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeEach(() => {
  windowOf("compact");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function open(first: GameView) {
  const onLeave = vi.fn();
  const table = (state: GameView) => (
    <Table
      game={{ game: "g1", seq: 1, view: state, events: [], log: [] }}
      onDecide={vi.fn()}
      onLeave={onLeave}
    />
  );
  const { rerender } = render(table(first));
  return {
    onLeave,
    update: (next: GameView) => {
      rerender(table(next));
    },
  };
}

const menu = () => screen.getByRole("region", { name: "Menu" });
const buttons = (container: HTMLElement) =>
  within(container)
    .getAllByRole("button")
    .map((button) => button.textContent);
const ended = view({ result: { reason: "victory", winners: [0], scores: [3, 1] } });

describe("Menu", () => {
  test.each(["compact", "short"] as const)(
    "a %s window has Help, Leave game and what the footer holds in a fifth tab",
    (viewport) => {
      windowOf(viewport);
      open(view({ turn: { number: 9, seat: 0, step: "main_action" } }));
      const tab = screen.getByRole("tab", { name: "Menu" });
      expect(screen.getAllByRole("tab").at(-1)).toBe(tab);
      expect(tab.getAttribute("aria-controls")).toBe(menu().parentElement?.id);
      fireEvent.click(tab);
      expect(screen.getByRole("region", { name: "Table" }).dataset["pane"]).toBe("menu");
      expect(buttons(menu())).toEqual(["Leave game", "Help"]);
      expect(screen.getAllByRole("button", { name: /^(Help|Leave game)$/ })).toHaveLength(2);
      expect(within(menu()).getByRole("img", { name: "Plepic Games" })).toBeTruthy();
      expect(within(menu()).getByText("Version dev")).toBeTruthy();
      for (const name of ["Report a problem", "Suggest a change"]) {
        const href = within(menu()).getByRole("link", { name }).getAttribute("href") ?? "";
        expect(Object.fromEntries(new URL(href).searchParams)).toMatchObject({
          "game-id": "g1",
          turn: "9",
          screen: "table",
        });
      }
    },
  );

  test.each(["medium", "wide"] as const)(
    "a %s window has the buttons beside the table",
    (viewport) => {
      windowOf(viewport);
      open(view());
      expect(screen.queryByRole("region", { name: "Menu" })).toBeNull();
      expect(screen.queryByRole("tab")).toBeNull();
      const table = screen.getByRole("region", { name: "Table" });
      for (const name of ["Help", "Leave game"])
        expect(table.contains(screen.getByRole("button", { name }))).toBe(false);
    },
  );

  test("the plain table has no Menu on a phone and keeps its buttons", () => {
    window.history.replaceState(null, "", "/?plain=1");
    open(view());
    expect(screen.queryByRole("region", { name: "Menu" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^(Help|Leave game)$/ })).toHaveLength(2);
  });

  test("a watcher has Help alone", () => {
    open(view({ you: null }));
    expect(buttons(menu())).toEqual(["Help"]);
  });

  test("Leave game asks first and leaves once", () => {
    const { onLeave } = open(view());
    const leave = within(menu()).getByRole("button", { name: "Leave game" });
    fireEvent.click(leave);
    expect(onLeave).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Leave game?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Leave game" }));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(leave).toHaveProperty("disabled", true);
  });

  test.each([
    ["Help", "Rulebook help"],
    ["Leave game", "Leave game?"],
  ])("the dialog of %s stays in view when a decision moves the pane", (button, name) => {
    const { update } = open(view());
    fireEvent.click(screen.getByRole("tab", { name: "Menu" }));
    fireEvent.click(within(menu()).getByRole("button", { name: button }));
    const options = [{ id: "s-1", label: "Draft Depot", card: "s-1" }];
    const supply = [{ instance: "s-1", cardId: "mod-depot" }];
    update(view({ supply, pending: { id: "d1", seat: 0, kind: "draft", options } }));
    expect(screen.getByRole("region", { name: "Table" }).dataset["pane"]).toBe("supply");
    // A pane out of view is not drawn, and neither is what it holds.
    expect(menu().contains(screen.getByRole("dialog", { name }))).toBe(false);
  });

  test("after the game Menu has Show result and Back to lobby", () => {
    const { onLeave, update } = open(view());
    update(ended);
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    expect(buttons(menu())).toEqual(["Show result", "Back to lobby", "Help"]);
    const href = within(menu()).getByRole("link", { name: "Report a problem" });
    expect(href.getAttribute("href")).toContain("screen=result");
    fireEvent.click(within(menu()).getByRole("button", { name: "Show result" }));
    expect(screen.getByRole("dialog", { name: "Game result" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    fireEvent.click(within(menu()).getByRole("button", { name: "Back to lobby" }));
    expect(onLeave).toHaveBeenCalledOnce();
  });
});
