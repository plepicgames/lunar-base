// A scripted table for the mobile specs, real touches on it, and the
// measurements of docs/working/mobile/plan.md. The spec answers the socket, as
// table-layout.spec.ts does, so a table costs no game.
import type { Locator, Page } from "@playwright/test";
import type { GameView } from "../../src/protocol/messages.ts";
import { player, view } from "../../src/client/testing/view-fixture.ts";
import { expect } from "../fixtures.ts";

const NAMES = ["Ann", "Bea", "Cy", "Dee", "Eve", "Flo"];
/** The least side of a control a finger can press. */
export const TAP_MIN = 44;

/** The first Main Action of a game: a lead and three buttons in the decision bar. */
const mainAction: NonNullable<GameView["pending"]> = {
  id: "d2",
  seat: 0,
  kind: "main_action",
  options: [
    { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 },
    { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0", box: 1 },
    { id: "station-0:2", label: "Terran Outpost: Resell x2, Draw", card: "station-0", box: 2 },
  ],
};

/** Ann's table in mid-game, with three cards in her hand. */
export function tableView(seats: number, overrides: Partial<GameView> = {}): GameView {
  const cards = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      instance: `${prefix}${String(i)}`,
      cardId: "mod-depot",
    }));
  return view({
    config: { seats, influences: false, kickstarter: false },
    players: NAMES.slice(0, seats).map((name, seat) =>
      player(seat, {
        name,
        credits: 7,
        colonists: 4,
        achievements: ["atom", "dog"],
        handSize: 3,
      }),
    ),
    hand: cards("h", 3),
    supply: cards("s", seats + 3),
    pending: mainAction,
    ...overrides,
  });
}

/** Two lines for each seat; every second one names a card, so it holds a button. */
function tableLog(seats: number) {
  return NAMES.slice(0, seats).flatMap((name, seat) => [
    { type: "turn_started", seat, turn: seat + 1, text: `${name} started turn.` },
    {
      type: "card_drafted",
      seat,
      card: { instance: `l${String(seat)}`, cardId: "mod-depot" },
      text: `${name} drafted Depot.`,
    },
  ]);
}

async function enter(page: Page, query: string, after: readonly object[]): Promise<void> {
  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((raw) => {
      if ((JSON.parse(String(raw)) as { type: string }).type !== "hello") return;
      const welcome = {
        type: "welcome",
        protocol: 1,
        token: "0123456789abcdef0123456789abcdef",
        name: "Ann",
        jev: false,
      };
      for (const message of [welcome, ...after]) socket.send(JSON.stringify(message));
    });
  });
  await page.goto(`./${query}`);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
}

/** The lobby, before any game. */
export async function showLobby(page: Page): Promise<void> {
  await enter(page, "", []);
  await expect(page.getByRole("button", { name: "Create game" })).toBeVisible();
}

/** The table of `state`; the plain table with the query `?plain=1`. */
export async function showTable(page: Page, state: GameView, query = ""): Promise<void> {
  const events = tableLog(state.players.length);
  await enter(page, query, [{ type: "game.update", game: "g1", seq: 1, view: state, events }]);
  // Attached and not visible: on a phone some of the table has no room to be seen.
  await expect(page.getByRole("button", { name: "Leave game", exact: true })).toBeAttached();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** What is drawn of a region: its box without what the window or a scrolling parent cuts off. */
export interface Region extends Box {
  readonly cut: boolean;
}

/**
 * The named regions of the table, and each link and image of the footer. One
 * with no width or no height is left out: a hidden pane, or no room at all.
 */
export async function regions(page: Page): Promise<Record<string, Region>> {
  return await page.evaluate(() => {
    const names = ["Opponents", "Supply", "Base", "Log", "Your decision", "Your hand", "Ann (you)"];
    const found = names.map((name): [string, Element | null] => [
      name,
      document.querySelector(`section[aria-label="${name}"]`),
    ]);
    const footer = [...document.querySelectorAll("footer a, footer img")].map(
      (element): [string, Element] => [
        `footer: ${element.getAttribute("alt") ?? element.textContent}`,
        element,
      ],
    );
    const drawn = (element: Element) => {
      const box = element.getBoundingClientRect();
      const clips = [new DOMRect(0, 0, window.innerWidth, window.innerHeight)];
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflow !== "visible") {
          clips.push(parent.getBoundingClientRect());
        }
      }
      const left = Math.max(box.left, ...clips.map((clip) => clip.left));
      const top = Math.max(box.top, ...clips.map((clip) => clip.top));
      const right = Math.min(box.right, ...clips.map((clip) => clip.right));
      const bottom = Math.min(box.bottom, ...clips.map((clip) => clip.bottom));
      const lost = Math.max(left - box.left, top - box.top, box.right - right, box.bottom - bottom);
      return { left, top, right, bottom, cut: lost > 0.5 };
    };
    return Object.fromEntries(
      [...found, ...footer].flatMap(([name, element]) => {
        if (element === null) return [];
        const { width, height } = element.getBoundingClientRect();
        return width === 0 || height === 0 ? [] : [[name, drawn(element)]];
      }),
    );
  });
}

export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`${locator.toString()} has no box`);
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

/** The names of the boxes that lie partly or wholly outside the window, to half a pixel. */
export function outside(page: Page, boxes: Record<string, Box>): string[] {
  const size = page.viewportSize();
  if (size === null) throw new Error("the page has no viewport");
  return Object.entries(boxes)
    .filter(
      ([, box]) =>
        box.left < -0.5 ||
        box.top < -0.5 ||
        box.right > size.width + 0.5 ||
        box.bottom > size.height + 0.5,
    )
    .map(([name]) => name);
}

/** Each pair of boxes that share more than half a pixel. */
export function overlaps(boxes: Record<string, Box>): string[] {
  const entries = Object.entries(boxes);
  return entries.flatMap(([name, one], index) =>
    entries
      .slice(index + 1)
      .filter(
        ([, other]) =>
          Math.min(one.right, other.right) - Math.max(one.left, other.left) > 0.5 &&
          Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 0.5,
      )
      .map(([other]) => `${name} and ${other}`),
  );
}

/**
 * The drawn controls a finger cannot press: a button under 44x44 px, any other
 * control under 44 px one way or 24 px the other. A label that holds its field
 * is pressed as one with it, so the label is measured.
 */
export async function smallControls(page: Page): Promise<string[]> {
  return await page.evaluate((least) => {
    const controls = [...document.querySelectorAll("button, a[href], input, select")];
    return controls.flatMap((control) => {
      const { width, height } = (control.closest("label") ?? control).getBoundingClientRect();
      if (width === 0 || height === 0) return [];
      const short = Math.min(width, height);
      const fits = control.matches("button")
        ? short >= least
        : short >= 24 && Math.max(width, height) >= least;
      if (fits) return [];
      const name =
        control.ariaLabel ??
        control.querySelector("img")?.alt ??
        (control.closest("label") ?? control).textContent;
      return [`${name} ${String(Math.round(width))}x${String(Math.round(height))}`];
    });
  }, TAP_MIN);
}

type Point = { readonly x: number; readonly y: number };

/** A point of the window where a finger lands on the first of these it can reach, or null. */
export async function reach(locator: Locator): Promise<Point | null> {
  return await locator.evaluateAll((elements) => {
    const parts = [0.5, 0.25, 0.75, 0.1, 0.9, 0.02, 0.98];
    for (const element of elements) {
      const { left, top, width, height } = element.getBoundingClientRect();
      for (const down of parts) {
        for (const across of parts) {
          const point = { x: left + width * across, y: top + height * down };
          const hit = document.elementFromPoint(point.x, point.y);
          if (hit !== null && element.contains(hit)) return point;
        }
      }
    }
    return null;
  });
}

/** Puts a finger on the point and returns what lifts it. */
export async function hold(page: Page, point: Point): Promise<() => Promise<void>> {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  return async () => {
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
  };
}

/** Two frames: whatever the last event changed is drawn. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done();
          });
        });
      }),
  );
}
