import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { player, view } from "../testing/view-fixture.ts";
import { Table } from "./Table.tsx";

afterEach(cleanup);

const mount = (over: Partial<GameView> = {}) =>
  render(
    <Table
      game={{ game: "g1", seq: 1, view: view(over), events: [], log: [] }}
      onDecide={vi.fn()}
      onLeave={vi.fn()}
    />,
  );
const influences = { seats: 2, influences: true, kickstarter: false };
const goalIn = (element: HTMLElement) => element.querySelector("[data-goal]")?.textContent;

test("the table says what wins, with the targets of the view", () => {
  mount({ targets: { credits: 27, colonists: 14, achievements: 6 } });
  expect(goalIn(screen.getByRole("region", { name: "Table" }))).toBe(
    "To win: 27 Credits, 14 colonists or 6 achievements",
  );
});

test("with the Influence option it says the fourth way too", () => {
  mount({ config: influences });
  expect(goalIn(screen.getByRole("region", { name: "Table" }))).toBe(
    "To win: 20 Credits, 10 colonists or 5 achievements, " +
      "or 4 Influences in your hand at the end of your turn",
  );
});

test("each number of the goal has the badge of its counter, the Credits dial too", () => {
  mount();
  const badges = (element: Element | null) =>
    [...(element?.querySelectorAll("[data-badge]") ?? [])].map((badge) =>
      badge.getAttribute("src"),
    );
  const goal = badges(document.querySelector("[data-goal]"));
  expect(goal).toHaveLength(3);
  const mine = screen.getByRole("group", { name: "Ann (you)" });
  expect(badges(mine)).toEqual(goal);
  expect(badges(within(mine).getByRole("group", { name: "Credits 3 of 20" }))).toEqual([goal[0]]);
});

test("every counter tells a mouse the name that a screen reader hears", () => {
  mount({ config: influences, players: [player(0, { achievements: ["atom"] }), player(1)] });
  const mine = screen.getByRole("group", { name: "Ann (you)" });
  const groups = within(mine).getAllByRole("group");
  expect(groups.map((group) => group.title)).toEqual([
    "Credits 3 of 20",
    "Colonists 0 of 10",
    "Cards in hand: 2",
    "Orbs. Red 0, blue 0, yellow 0, wild 0",
    "Achievements 1 of 5",
    "Influences 0 of 4",
  ]);
  for (const group of groups) expect(group.getAttribute("aria-label")).toBe(group.title);
});

test("Help begins with the same goal, before the rulebook pages", () => {
  mount({ config: influences });
  const table = goalIn(screen.getByRole("region", { name: "Table" }));
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const help = screen.getByRole("dialog", { name: "Rulebook help" });
  const first = within(help).getAllByRole("region")[0];
  expect(first.getAttribute("aria-label")).toBe("How to win");
  expect(goalIn(first)).toBe(table);
});
