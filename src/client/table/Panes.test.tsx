import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { buildView } from "../testing/build-fixture.ts";
import { matchMediaWhere } from "../testing/phone.ts";
import { player, view } from "../testing/view-fixture.ts";
import { Table } from "./Table.tsx";

let width = 390;

beforeEach(() => {
  width = 390;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === `(min-width: ${width >= 1024 ? "1024" : "none"}px)`,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(first: GameView) {
  const table = (state: GameView) => (
    <Table
      game={{ game: "g1", seq: 1, view: state, events: [], log: [] }}
      onDecide={vi.fn()}
      onLeave={vi.fn()}
    />
  );
  const { rerender } = render(table(first));
  return (next: GameView) => {
    rerender(table(next));
  };
}

const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`) });
const inView = () => screen.getByRole("tab", { selected: true }).textContent;
const pane = () => screen.getByRole("region", { name: "Table" }).dataset["pane"];

const supply = [{ instance: "s-1", cardId: "mod-depot" }];
function draft(id: string): GameView {
  const options = [{ id: "s-1", label: "Draft Depot", card: "s-1" }];
  return view({ supply, pending: { id, seat: 0, kind: "draft", options } });
}
function discard(id: string): GameView {
  const options = [{ id: "c-1", label: "Discard Depot", card: "c-1" }];
  return view({ supply, pending: { id, seat: 0, kind: "discard", options } });
}

describe("the panes of the phone table", () => {
  test("a wide table has no tabs and no pane", () => {
    width = 1280;
    open(draft("d1"));
    expect(screen.queryByRole("tablist")).toBeNull();
    const table = screen.getByRole("region", { name: "Table" });
    expect(table.dataset).toMatchObject({ viewport: "wide" });
    expect(table.dataset["pane"]).toBeUndefined();
  });

  test("the Base is in view while nothing is asked", () => {
    open(view());
    expect(screen.getByRole("region", { name: "Table" }).dataset["viewport"]).toBe("compact");
    expect(screen.getAllByRole("tab").map((each) => each.textContent)).toEqual([
      "Base",
      "Supply",
      "Players",
      "Log",
      "Menu",
    ]);
    expect([inView(), pane()]).toEqual(["Base", "base"]);
  });

  test("a decision brings its pane into view, which stays after the decision", () => {
    const update = open(view());
    update(draft("d1"));
    expect([inView(), pane()]).toEqual(["Supply Pick", "supply"]);
    update(view({ supply }));
    expect([inView(), pane()]).toEqual(["Supply", "supply"]);
    update(discard("d2"));
    expect(pane()).toBe("supply");
    update(buildView());
    expect([inView(), pane()]).toEqual(["Base Pick", "base"]);
  });

  test("a press on a tab wins until the next decision", () => {
    const update = open(draft("d1"));
    fireEvent.click(tab("Log"));
    expect(pane()).toBe("log");
    update(draft("d1"));
    expect(pane()).toBe("log");
    expect(tab("Supply").textContent, "the mark shows the way back").toBe("Supply Pick");
    update(draft("d2"));
    expect(pane()).toBe("supply");
  });

  test("picking a Module of the hand brings the Base back", () => {
    open(buildView());
    fireEvent.click(tab("Supply"));
    fireEvent.click(screen.getByRole("button", { name: "Build Depot" }));
    expect(pane()).toBe("base");
  });

  test("on its side the tabs are a rail that the arrows up and down move in", () => {
    open(view());
    const tabs = screen.getByRole("tablist");
    expect(tabs.getAttribute("aria-orientation")).toBe("horizontal");
    fireEvent.keyDown(tabs, { key: "ArrowDown" });
    expect(pane(), "a bar leaves them to the page").toBe("base");
    cleanup();
    vi.stubGlobal("matchMedia", matchMediaWhere("(max-height: 500px)", "(min-width: 640px)"));
    open(view());
    const rail = screen.getByRole("tablist");
    expect(rail.getAttribute("aria-orientation")).toBe("vertical");
    fireEvent.keyDown(rail, { key: "ArrowDown" });
    expect(pane()).toBe("supply");
    fireEvent.keyDown(rail, { key: "ArrowUp" });
    fireEvent.keyDown(rail, { key: "ArrowUp" });
    expect(pane()).toBe("menu");
    expect(document.activeElement).toBe(tab("Menu"));
  });

  test("View Base shows that Base", () => {
    open(view({ players: [player(0), player(1)] }));
    fireEvent.click(tab("Players"));
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    expect(pane()).toBe("base");
    expect(screen.getByRole("heading", { name: "Bea's Base" })).toBeTruthy();
  });

  test("the strip has a chip per player, you first; a wide table has none", () => {
    const players = [player(0), player(1), player(2, { name: "Cy" })];
    open(view({ you: 1, players }));
    const strip = screen.getByRole("region", { name: "Progress" });
    const names = within(strip)
      .getAllByRole("button")
      .map((chip) => chip.getAttribute("aria-label")?.split(":")[0]);
    expect(names).toEqual(["Bea (you)", "Ann", "Cy"]);
    cleanup();
    width = 1280;
    open(view({ players }));
    expect(screen.queryByRole("region", { name: "Progress" })).toBeNull();
  });

  test("a chip opens its player in the Players pane", () => {
    open(view({ players: [player(0), player(1), player(2, { name: "Cy" })] }));
    for (const [chip, panel] of [
      [/^Cy:/, "Cy"],
      [/^Ann \(you\):/, "Ann (you)"],
    ] as const) {
      fireEvent.click(tab("Base"));
      fireEvent.click(screen.getByRole("button", { name: chip }));
      expect(pane()).toBe("players");
      const opened = document.activeElement as HTMLElement;
      expect(within(opened).getByRole("group", { name: panel })).toBeTruthy();
      expect(within(opened).getAllByRole("group", { name: /^Credits/ })).toHaveLength(1);
    }
  });

  test("your own target button is in the panel of your counters", () => {
    const options = [0, 1].map((seat) => ({
      id: String(seat),
      label: `Player ${String(seat + 1)} Discards`,
      target: seat,
    }));
    open(view({ pending: { id: "d1", seat: 0, kind: "target", options } }));
    const own = screen.getByRole("button", { name: "Player 1 Discards" }).parentElement;
    if (own === null) throw new Error("the button has no panel");
    expect(within(own).getByRole("group", { name: "Ann (you)" })).toBeTruthy();
    expect(screen.getAllByRole("group", { name: "Ann (you)" })).toHaveLength(1);
  });

  test("the tabs are one stop of the keyboard, and the arrows, Home and End move in them", () => {
    open(view());
    const stops = () =>
      screen.getAllByRole("tab").flatMap((each) => (each.tabIndex === 0 ? [each.textContent] : []));
    expect(stops()).toEqual(["Base"]);
    act(() => {
      tab("Base").focus();
    });
    for (const [key, expected] of [
      ["ArrowRight", "Supply"],
      ["End", "Menu"],
      ["ArrowRight", "Base"],
      ["ArrowLeft", "Menu"],
      ["Home", "Base"],
    ]) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key });
      expect([key, document.activeElement?.textContent, inView()]).toEqual([
        key,
        expected,
        expected,
      ]);
      expect(stops()).toEqual([expected]);
    }
  });

  test("each tab names its panel, and the panel its tab and its regions", () => {
    open(view({ influencesInGame: ["Blood Moon"] }));
    const regions = {
      Base: ["Base"],
      Supply: ["Supply"],
      Players: ["Opponents"],
      Log: ["Influences in this game", "Log"],
      Menu: ["Menu"],
    };
    expect(screen.getAllByRole("tabpanel")).toHaveLength(5);
    for (const [name, expected] of Object.entries(regions)) {
      const panel = document.getElementById(tab(name).getAttribute("aria-controls") ?? "");
      if (panel === null) throw new Error(`${name} controls nothing`);
      expect(panel.getAttribute("role")).toBe("tabpanel");
      expect(panel.getAttribute("aria-labelledby")).toBe(tab(name).id);
      const held = [...panel.children].map((each) => each.getAttribute("aria-label"));
      expect(held).toEqual(expected);
    }
  });

  test("a wide table has regions and no panel", () => {
    width = 1280;
    open(view({ influencesInGame: ["Blood Moon"] }));
    expect(screen.queryAllByRole("tabpanel")).toEqual([]);
    for (const name of ["Base", "Supply", "Opponents", "Influences in this game", "Log"])
      expect(screen.getByRole("region", { name })).toBeTruthy();
    expect(document.querySelectorAll("[aria-labelledby$=tab]")).toHaveLength(0);
  });
});
