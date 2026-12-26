import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import type { GameState } from "../connection.ts";
import { Log } from "./Log.tsx";
import { player } from "../testing/view-fixture.ts";
type ViewEvent = GameState["events"][number];

afterEach(cleanup);

const turn = (number: number): ViewEvent => ({
  type: "turn_started",
  seat: 0,
  turn: number,
  text: `Ann started turn ${String(number)}.`,
});
const seen: ViewEvent = {
  type: "hand_seen",
  looker: 0,
  opponent: 1,
  cards: [
    { instance: "c1", cardId: "mod-depot" },
    { instance: "c2", cardId: "mod-lab" },
  ],
  text: "Ann looked at Bea's hand: Depot, Laboratory.",
};

test("appends three updates in order, separates turns and follows the newest line", () => {
  const events = [
    turn(1),
    { type: "card_drawn", seat: 0, text: "Ann drew a card." } as ViewEvent,
    turn(2),
  ];
  const { rerender } = render(<Log lines={[events[0].text]} events={events.slice(0, 1)} />);
  const region = screen.getByRole("region", { name: "Log" });
  expect(region.getAttribute("aria-live")).toBe("polite");
  Object.defineProperties(region, {
    scrollHeight: { configurable: true, value: 300 },
    clientHeight: { configurable: true, value: 100 },
  });
  rerender(
    <Log lines={events.slice(0, 2).map((event) => event.text)} events={events.slice(0, 2)} />,
  );
  expect(region.scrollTop).toBe(300);
  rerender(<Log lines={events.map((event) => event.text)} events={events} />);
  // A turn is its heading alone. A seat without a name keeps the engine's words.
  expect(
    within(region)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Turn 1 · Player 1", "Ann drew a card.", "Turn 2 · Player 1"]);
  expect(within(region).getByRole("heading", { name: "Turn 2 · Player 1" }).dataset["turn"]).toBe(
    "2",
  );
  expect(region.scrollTop).toBe(300);
});

test("private look opens once with every seen card and retains its sentence after closing", () => {
  const players = [player(0), player(1)];
  const { rerender } = render(<Log lines={[]} events={[]} players={players} />);
  rerender(<Log lines={[seen.text]} events={[seen]} players={players} />);
  const dialog = screen.getByRole("dialog", { name: "Bea's hand" });
  expect(within(dialog).getAllByRole("img")).toHaveLength(2);
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog", { name: "Bea's hand" })).toBeNull();
  expect(screen.getByText(/Ann looked at Bea's hand:/)).toBeTruthy();
  rerender(<Log lines={[seen.text]} events={[seen]} players={players} />);
  expect(screen.queryByRole("dialog", { name: "Bea's hand" })).toBeNull();
});

test("a private look in restored history stays in the log without reopening its dialog", () => {
  const players = [player(0), player(1)];
  const { rerender } = render(<Log lines={[seen.text]} events={[seen]} players={players} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText(/Ann looked at Bea's hand:/)).toBeTruthy();

  const next: ViewEvent = {
    ...seen,
    cards: [{ instance: "c3", cardId: "mod-depot" }],
    text: "Ann looked at Bea's hand: Depot.",
  };
  rerender(<Log lines={[seen.text, next.text]} events={[seen, next]} players={players} />);
  expect(
    within(screen.getByRole("dialog", { name: "Bea's hand" })).getAllByRole("img"),
  ).toHaveLength(1);
});

test("public look adds a sentence without opening a dialog", () => {
  const event: ViewEvent = {
    type: "hand_seen",
    looker: 1,
    opponent: 0,
    text: "Bea looked at Ann's hand.",
  };
  render(<Log lines={[event.text]} events={[event]} />);
  expect(screen.getByText(event.text)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a named card in a sentence opens the zoom view", () => {
  render(<Log lines={[seen.text]} events={[seen]} players={[player(0), player(1)]} />);
  fireEvent.click(
    within(screen.getByRole("region", { name: "Log" })).getByRole("button", { name: "Depot" }),
  );
  expect(screen.getByRole("dialog", { name: "Depot" })).toBeTruthy();
});

test("reading older lines prevents automatic scrolling until the reader reaches the bottom", () => {
  const first = turn(1);
  const second = turn(2);
  const third = turn(3);
  const { rerender } = render(<Log lines={[first.text]} events={[first]} />);
  const region = screen.getByRole("region", { name: "Log" });
  Object.defineProperties(region, {
    scrollHeight: { configurable: true, value: 300 },
    clientHeight: { configurable: true, value: 100 },
  });
  region.scrollTop = 20;
  fireEvent.scroll(region);
  rerender(<Log lines={[first.text, second.text]} events={[first, second]} />);
  expect(region.scrollTop).toBe(20);
  region.scrollTop = 200;
  fireEvent.scroll(region);
  rerender(<Log lines={[first.text, second.text, third.text]} events={[first, second, third]} />);
  expect(region.scrollTop).toBe(300);
});

test("scrolled up, a button goes to the newest line, and the log follows it again", () => {
  const lines = [turn(1), turn(2), turn(3)];
  const log = (count: number) => (
    <Log lines={lines.slice(0, count).map(({ text }) => text)} events={lines.slice(0, count)} />
  );
  const { rerender } = render(log(1));
  const region = screen.getByRole("region", { name: "Log" });
  const newest = () => screen.queryByRole("button", { name: "Newest" });
  Object.defineProperties(region, {
    scrollHeight: { configurable: true, value: 300 },
    clientHeight: { configurable: true, value: 100 },
  });
  rerender(log(2));
  expect(newest()).toBeNull();
  region.scrollTop = 20;
  fireEvent.scroll(region);
  // It is no news to a screen reader, which hears the new lines.
  expect(newest()?.closest("[aria-live]")?.getAttribute("aria-live")).toBe("off");
  fireEvent.click(newest() as HTMLElement);
  expect(region.scrollTop).toBe(300);
  expect(newest()).toBeNull();
  expect(document.activeElement).toBe(region);
  region.scrollTop = 200;
  rerender(log(3));
  expect(region.scrollTop).toBe(300);
});

test("a sentence names each player by name, in every place", () => {
  const players = [player(0), player(1), player(2, { name: "Player 2" })];
  const texts = [
    "Player 1 stole 2 Credits from Player 2.",
    "Player 1's Station flipped to Shackleton. Player 3's Station flipped to Dark Side.",
    "Player 5 drew a card.",
  ];
  const events = texts.map((text) => ({ type: "card_drawn", seat: 0, text }) as ViewEvent);
  render(<Log lines={texts} events={events} players={players} />);
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "Ann stole 2 Credits from Bea.",
    "Ann's Station flipped to Shackleton. Player 2's Station flipped to Dark Side.",
    "Player 5 drew a card.",
  ]);
});

test("a player named as a card is no link to it, and the card in the sentence is", () => {
  const event = {
    type: "module_built",
    seat: 0,
    card: { instance: "c1", cardId: "mod-depot" },
    text: "Player 1 built Depot.",
  } as unknown as ViewEvent;
  render(<Log lines={[event.text]} events={[event]} players={[player(0, { name: "Depot" })]} />);
  const line = screen.getByRole("listitem");
  expect(line.textContent).toBe("Depot built Depot.");
  expect(within(line).getAllByRole("button", { name: "Depot" })).toHaveLength(1);
  expect(line.firstChild?.nodeType).toBe(Node.TEXT_NODE);
  fireEvent.click(within(line).getByRole("button", { name: "Depot" }));
  expect(screen.getByRole("dialog", { name: "Depot" })).toBeTruthy();
});

test("a private look in the engine's words shows names, and stays closed when restored", () => {
  const event: ViewEvent = { ...seen, text: "Player 1 looked at Player 2's hand: Depot." };
  render(<Log lines={[event.text]} events={[event]} players={[player(0), player(1)]} />);
  expect(screen.getByRole("listitem").textContent).toBe("Ann looked at Bea's hand: Depot.");
  expect(screen.queryByRole("dialog")).toBeNull();
});

const drawn = (text: string, ...cardIds: string[]): ViewEvent =>
  ({
    type: "influences_revealed",
    seat: 0,
    cards: cardIds.map((cardId, at) => ({ instance: `r${String(at)}`, cardId })),
    text,
  }) as ViewEvent;

test("a turn is headed by the name of its player, and by (you) only for the one who plays", () => {
  const events = [turn(1), { ...turn(2), seat: 1 } as ViewEvent];
  const log = (you: number | null) => (
    <Log
      lines={events.map(({ text }) => text)}
      events={events}
      players={[player(0), player(1)]}
      you={you}
    />
  );
  const headings = () =>
    screen.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
  const { rerender } = render(log(0));
  expect(headings()).toEqual(["Turn 1 · Ann (you)", "Turn 2 · Bea"]);
  rerender(log(null));
  expect(headings()).toEqual(["Turn 1 · Ann", "Turn 2 · Bea"]);
});

test("one divider lies before the first event after your last choice, and moves no reader", () => {
  const events = [turn(1), drawn("One."), drawn("Two.")];
  const log = (count: number, since: number | null, you: number | null = 0) => (
    <Log
      lines={events.slice(0, count).map(({ text }) => text)}
      events={events.slice(0, count)}
      you={you}
      sinceChoice={since}
    />
  );
  const divided = () =>
    screen
      .getAllByRole("listitem")
      .flatMap((item, at) => (item.textContent.startsWith("Since your last choice") ? [at] : []));
  const { rerender } = render(log(1, null));
  expect(divided()).toEqual([]);
  // Nothing has happened since the choice.
  rerender(log(1, 1));
  expect(divided()).toEqual([]);
  const region = screen.getByRole("region", { name: "Log" });
  Object.defineProperties(region, {
    scrollHeight: { configurable: true, value: 300 },
    clientHeight: { configurable: true, value: 100 },
  });
  region.scrollTop = 20;
  fireEvent.scroll(region);
  const before = screen.getAllByRole("listitem");
  rerender(log(2, 1));
  rerender(log(3, 1));
  expect(divided()).toEqual([1]);
  expect(region.scrollTop).toBe(20);
  // The old lines are the same elements, so they are not read out again.
  expect(screen.getAllByRole("listitem")[0]).toBe(before[0]);
  rerender(log(3, 0));
  expect(divided()).toEqual([0]);
  rerender(log(3, 1, null));
  expect(divided()).toEqual([]);
});

test("a line stays the same element when older ones are let go", () => {
  const events = [turn(1), drawn("One."), drawn("Two."), drawn("Three.")];
  const log = (from: number, to: number) => (
    <Log
      lines={events.slice(from, to).map(({ text }) => text)}
      events={events.slice(from, to)}
      dropped={from}
    />
  );
  const { rerender } = render(log(0, 3));
  const before = screen.getAllByRole("listitem");
  rerender(log(1, 4));
  const after = screen.getAllByRole("listitem");
  expect(after.slice(0, 2)).toEqual(before.slice(1));
  expect(after[0]).toBe(before[1]);
  expect(after[2].textContent).toBe("Three.");
});

test.each([
  ["Ann built Depot.", ["mod-depot"], ["Depot."]],
  ["Ann showed Depot, Oort Dome.", ["mod-depot", "mod-oort-dome"], ["Depot,", "Oort Dome."]],
  ["Ann built Depot...", ["mod-depot"], ["Depot."]],
  ["Ann's Depot went. Bea drew.", ["mod-depot"], ["Depot"]],
])("the stop after a card's name stays with the name: %s", (text, cardIds, held) => {
  render(<Log lines={[text]} events={[drawn(text, ...cardIds)]} />);
  const line = screen.getByRole("listitem");
  expect(line.textContent).toBe(text);
  const links = within(line).getAllByRole("button");
  expect(links.map((link) => link.textContent)).toEqual(held);
  // Its accessible name is the card's alone.
  expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(
    held.map((name) => name.replace(/[.,]$/, "")),
  );
});

test("a turn that lacks its number or its seat keeps the sentence it came with", () => {
  const event = { type: "turn_started", text: "Player 1 started a turn." } as ViewEvent;
  render(<Log lines={[event.text]} events={[event]} players={[player(0)]} you={0} />);
  expect(screen.getByRole("listitem").textContent).toBe("Ann started a turn.");
  expect(screen.queryByRole("heading", { level: 4 })).toBeNull();
});
