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
      leaving={{ disabled: false, leave: vi.fn() }}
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

test("each of the four numbers of the goal has the badge of its counter, the Credits dial too", () => {
  mount({ config: influences });
  const badges = (element: Element | null) =>
    [...(element?.querySelectorAll("[data-badge]") ?? [])].map((badge) =>
      badge.getAttribute("src"),
    );
  const goal = badges(document.querySelector("[data-goal]"));
  expect(goal).toHaveLength(4);
  const mine = screen.getByRole("group", { name: "Ann (you)" });
  expect(badges(mine)).toEqual(goal);
  // A badge stands before its own number, in the sentence and on the counter.
  const beside = [...document.querySelectorAll("[data-goal] [data-badge]")].map(
    (badge) => badge.parentElement?.textContent,
  );
  expect(beside).toEqual(["20 Credits", "10 colonists", "5 achievements", "4 Influences"]);
  expect(badges(within(mine).getByRole("group", { name: "Influences 0 of 4" }))).toEqual([goal[3]]);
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

test("without the Influence option there is no fourth badge", () => {
  mount();
  expect(document.querySelectorAll("[data-goal] [data-badge]")).toHaveLength(3);
  expect(document.querySelector('[data-badge="influences"]')).toBeNull();
});

test("where two goals are needed the sentence says so, with the real targets", () => {
  mount({
    config: { ...influences, twoGoals: true, biggerBase: true },
    goalsNeeded: 2,
    targets: { credits: 30, colonists: 12, achievements: 6 },
  });
  expect(goalIn(screen.getByRole("region", { name: "Table" }))).toBe(
    "To win, any two at once: 30 Credits, 12 colonists, 6 achievements, " +
      "4 Influences in your hand at the end of your turn",
  );
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const how = screen.getByRole("region", { name: "How to win" });
  expect(how.textContent).toContain("two of these goals at the same moment; one alone does not");
  expect(how.textContent).toContain(
    "House rules: Meet two goals at once · Bigger base: 30 Credits, 12 colonists or 6 different achievements.",
  );
});

test("where four Influences do not win, neither the goal, the counters nor Help say they do", () => {
  mount({ config: { ...influences, noInfluenceVictory: true }, influenceVictory: false });
  expect(goalIn(screen.getByRole("region", { name: "Table" }))).toBe(
    "To win: 20 Credits, 10 colonists or 5 achievements",
  );
  expect(document.querySelector('[data-badge="influences"]')).toBeNull();
  expect(screen.queryByRole("group", { name: /Influences 0 of 4/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const help = screen.getByRole("dialog", { name: "Rulebook help" });
  expect(help.textContent).toContain("Four Influences do not win");
  expect(help.textContent).toContain("Influences are never counted.");
  expect(help.textContent).not.toContain("active player's four Influences");
});

test("Help promises no check of four Influences in a game without them", () => {
  mount({ config: { ...influences, influences: false, twoGoals: true }, goalsNeeded: 2 });
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const help = screen.getByRole("dialog", { name: "Rulebook help" });
  expect(help.textContent).toContain("Influences are never counted.");
  expect(help.textContent).not.toContain("active player's four Influences");
});

test("Help says nothing of house rules in a game without any", () => {
  mount({ config: influences });
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  const help = screen.getByRole("dialog", { name: "Rulebook help" });
  expect(help.textContent).toContain("The game ends as soon as somebody gets there.");
  expect(help.textContent).not.toMatch(/house rule/i);
});
