import type { Locator, Page, WebSocketRoute } from "@playwright/test";
import type { GameView, LobbyGame } from "../../src/protocol/messages.ts";
import { player, view } from "../../src/client/testing/view-fixture.ts";
import { expect } from "../fixtures.ts";

export const NAMES = ["Ann", "Bea", "Cy", "Dee", "Eve", "Flo"];
/** The longest name the lobby takes, at the widest letter and with no place to break it. */
export const LONGEST_NAME = "W".repeat(20);
export const TAP_MIN_PX = 44;
const ROUNDING_PX = 0.5;

const firstMainAction: NonNullable<GameView["pending"]> = {
  id: "d2",
  seat: 0,
  kind: "main_action",
  options: [
    { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 },
    { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0", box: 1 },
    { id: "station-0:2", label: "Terran Outpost: Resell x2, Draw", card: "station-0", box: 2 },
  ],
};

/** Your Station has a button for its other side, as it has in every game. */
function withOtherSide(seat: number): GameView["players"][number]["base"] {
  const { base } = player(seat);
  if (seat !== 0) return base;
  return { ...base, station: { ...base.station, named: "stn-shackleton" } };
}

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
        base: withOtherSide(seat),
        credits: 7,
        colonists: 4,
        achievements: ["atom", "dog"],
        handSize: 3,
      }),
    ),
    hand: cards("h", 3),
    supply: cards("s", seats + 3),
    pending: firstMainAction,
    ...overrides,
  });
}

export function withLongestNames(state: GameView): GameView {
  return { ...state, players: state.players.map((each) => ({ ...each, name: LONGEST_NAME })) };
}

function logWithCardLinks(seats: number) {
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

interface Sent {
  readonly type: string;
  readonly option?: string;
}

interface Connection {
  /** Everything the client sends is added to it. */
  readonly sent: Sent[];
  readonly socket: WebSocketRoute;
}

async function enter(
  page: Page,
  query: string,
  after: readonly object[],
  jev = false,
): Promise<Connection> {
  const sent: Sent[] = [];
  const open: { socket?: WebSocketRoute } = {};
  await page.routeWebSocket("**/ws", (socket) => {
    open.socket = socket;
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as Sent;
      sent.push(message);
      if (message.type !== "hello") return;
      const welcome = {
        type: "welcome",
        protocol: 1,
        token: "0123456789abcdef0123456789abcdef",
        name: "Ann",
        jev,
      };
      for (const message of [welcome, ...after]) socket.send(JSON.stringify(message));
    });
  });
  await page.goto(`./${query}`);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  await expect.poll(() => open.socket).toBeDefined();
  if (open.socket === undefined) throw new Error("the client never connected");
  return { sent, socket: open.socket };
}

export async function showLobby(
  page: Page,
  { jev, games = [] }: { readonly jev?: boolean; readonly games?: readonly LobbyGame[] } = {},
): Promise<Connection> {
  const connection = await enter(page, "", [{ type: "lobby.state", games }], jev);
  await expect(page.getByRole("button", { name: "Create game" })).toBeVisible();
  return connection;
}

/** Brings a pane of the phone table into view; a larger table shows them all at once. */
export async function showPane(page: Page, name: string): Promise<void> {
  if ((await page.getByRole("tablist").count()) === 0) return;
  await page.getByRole("tab", { name }).tap();
  await expect(page.getByRole("tab", { name, selected: true })).toBeVisible();
}

export async function showTable(page: Page, state: GameView, query = ""): Promise<Connection> {
  const events = logWithCardLinks(state.players.length);
  const update = { type: "game.update", game: "g1", seq: 1, view: state, events };
  const connection = await enter(page, query, [update]);
  // Attached and not visible: on a phone it is in Menu, which is out of view.
  const leave = { name: "Leave game", exact: true, includeHidden: true };
  await expect(page.getByRole("button", leave)).toBeAttached();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  return connection;
}

export function update(
  socket: WebSocketRoute,
  seq: number,
  state: GameView,
  events: object[] = [],
): void {
  socket.send(JSON.stringify({ type: "game.update", game: "g1", seq, view: state, events }));
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface VisibleRegion extends Box {
  readonly cut: boolean;
}

export async function visibleRegions(page: Page): Promise<Record<string, VisibleRegion>> {
  return await page.evaluate((rounding) => {
    const names = [
      "Progress",
      "Opponents",
      "Supply",
      "Base",
      "Log",
      "Menu",
      "Your decision",
      "Your hand",
      "Ann (you)",
    ];
    const found = names.map((name): [string, Element | null] => {
      const region = document.querySelector(`section[aria-label="${name}"]`);
      // On a phone your counters are a part of the Players pane and no region of their own.
      return [name, region?.closest('[aria-label="Opponents"] *') ? null : region];
    });
    const footer = [...document.querySelectorAll("footer a, footer img")].map(
      (element): [string, Element] => [
        `footer: ${element.getAttribute("alt") ?? element.textContent}`,
        element,
      ],
    );
    const visiblePart = (element: Element) => {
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
      return { left, top, right, bottom, cut: lost > rounding };
    };
    return Object.fromEntries(
      [...found, ...footer].flatMap(([name, element]) => {
        if (element === null) return [];
        const { width, height } = element.getBoundingClientRect();
        const hidden = width === 0 || height === 0;
        return hidden ? [] : [[name, visiblePart(element)]];
      }),
    );
  }, ROUNDING_PX);
}

export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`${locator.toString()} has no box`);
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

export function outsideWindow(page: Page, boxes: Record<string, Box>): string[] {
  const size = page.viewportSize();
  if (size === null) throw new Error("the page has no viewport");
  return Object.entries(boxes)
    .filter(
      ([, box]) =>
        box.left < -ROUNDING_PX ||
        box.top < -ROUNDING_PX ||
        box.right > size.width + ROUNDING_PX ||
        box.bottom > size.height + ROUNDING_PX,
    )
    .map(([name]) => name);
}

export function overlaps(boxes: Record<string, Box>): string[] {
  const entries = Object.entries(boxes);
  return entries.flatMap(([name, one], index) =>
    entries
      .slice(index + 1)
      .filter(
        ([, other]) =>
          Math.min(one.right, other.right) - Math.max(one.left, other.left) > ROUNDING_PX &&
          Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > ROUNDING_PX,
      )
      .map(([other]) => `${name} and ${other}`),
  );
}

export async function controlsTooSmallToPress(page: Page, within = "body"): Promise<string[]> {
  const controls = page.locator(within).locator("button, a[href], input, select");
  return await controls.evaluateAll((controls, least) => {
    return controls.flatMap((control) => {
      // A label that holds its field is pressed as one with it.
      const target = control.closest("label") ?? control;
      const { width, height } = target.getBoundingClientRect();
      if (width === 0 || height === 0) return [];
      const short = Math.min(width, height);
      const fits = control.matches("button")
        ? short >= least
        : short >= 24 && Math.max(width, height) >= least;
      if (fits) return [];
      const name = control.ariaLabel ?? control.querySelector("img")?.alt ?? target.textContent;
      return [`${name} ${String(Math.round(width))}x${String(Math.round(height))}`];
    });
  }, TAP_MIN_PX);
}

/**
 * What is wider than its room: the page, and each part of it that scrolls but for the players
 * strip, which is made to. The page is held against the window the test asked for, because a
 * phone widens `innerWidth` to what overflows.
 */
export async function sidewaysScroll(page: Page): Promise<string[]> {
  const window = page.viewportSize();
  if (window === null) throw new Error("the page has no viewport");
  return await page.evaluate((asked) => {
    const root = document.documentElement;
    const room = Math.min(asked, root.clientWidth);
    const faults = root.scrollWidth > room ? [`the page ${String(root.scrollWidth)}`] : [];
    const parts = document.querySelectorAll('[role="dialog"], [role="dialog"] *, section, ul, div');
    for (const part of parts) {
      const scrolls = ["auto", "scroll"].includes(getComputedStyle(part).overflowX);
      if (!scrolls && !part.matches('[role="dialog"]')) continue;
      if (part.ariaLabel === "Progress" || part.scrollWidth <= part.clientWidth) continue;
      const name = part.ariaLabel ?? part.className;
      faults.push(`${name} ${String(part.scrollWidth)} in ${String(part.clientWidth)}`);
    }
    return faults;
  }, window.width);
}

/** The corners and the middle of a control at which a press goes to something else. Rounded
 * corners take no press: `inset` is how far inside them it looks. */
export async function partsOutOfReach(control: Locator, inset = 1): Promise<string[]> {
  return await control.evaluate((element, inset) => {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    const points = {
      "top left": [left + inset, top + inset],
      "top right": [right - inset, top + inset],
      middle: [left + width / 2, top + height / 2],
      "bottom left": [left + inset, bottom - inset],
      "bottom right": [right - inset, bottom - inset],
    };
    return Object.entries(points)
      .filter(([, [x, y]]) => !element.contains(document.elementFromPoint(x, y)))
      .map(([name]) => name);
  }, inset);
}

type Point = { readonly x: number; readonly y: number };

export async function firstReachablePoint(locator: Locator): Promise<Point | null> {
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

export async function touchAndHold(page: Page, point: Point): Promise<() => Promise<void>> {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  return async () => {
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
  };
}

export async function dragTouch(page: Page, from: Point, to: Point): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Point[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const steps = 8;
  await touch("touchStart", [from]);
  for (let step = 1; step <= steps; step += 1) {
    const part = step / steps;
    const x = from.x + (to.x - from.x) * part;
    const y = from.y + (to.y - from.y) * part;
    await touch("touchMove", [{ x, y }]);
  }
  await touch("touchEnd", []);
  await session.detach();
}

/** A tap on the button of a zoom view that answers: the view ignores it while it has just opened. */
export async function tapAnswer(page: Page, name: string): Promise<void> {
  const open = page.getByRole("dialog");
  await expect(open).toBeVisible();
  // By its name: the answer can bring the dialog of the next decision.
  const card = (await open.getByRole("heading").textContent()) ?? "";
  const view = page.getByRole("dialog", { name: card, exact: true });
  await page.waitForTimeout(450);
  await view.getByRole("button", { name, exact: true }).tap();
  await expect(view).toHaveCount(0);
}

/**
 * Records each key, each press of a mouse or pen and each click from a script
 * that the page gets from now on. A tap's own click is trusted and is not one.
 */
export async function recordOtherInput(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { otherInput: seen });
    const listen = <K extends keyof WindowEventMap>(
      type: K,
      other: (event: WindowEventMap[K]) => string | null,
    ) => {
      window.addEventListener(
        type,
        (event) => {
          const found = other(event);
          if (found !== null) seen.push(found);
        },
        true,
      );
    };
    listen("keydown", ({ key }) => `key ${key}`);
    listen("pointerdown", ({ pointerType }) => (pointerType === "touch" ? null : pointerType));
    listen("click", ({ isTrusted }) => (isTrusted ? null : "click from a script"));
  });
  return async () =>
    await page.evaluate(() => (window as unknown as { otherInput: string[] }).otherInput);
}

/** Two fingers side by side around a point, moved from one distance to another. */
export async function pinch(page: Page, middle: Point, from: number, to: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const fingers = (apart: number) =>
    [-1, 1].map((side, id) => ({ x: middle.x + (side * apart) / 2, y: middle.y, id }));
  const steps = 8;
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: fingers(from),
  });
  for (let step = 1; step <= steps; step += 1) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(from + ((to - from) * step) / steps),
    });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

// The emulated browser has no bars, so no box shows the difference between `vh` and `dvh`.
// A `vh` that a later `dvh` overrides is not in the rule the browser keeps.
export async function rulesAsTallAsVh(page: Page): Promise<string[]> {
  return await page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule) => rule instanceof CSSStyleRule)
      .filter(({ style }) => [style.height, style.minHeight].includes("100vh"))
      .map((rule) => rule.selectorText),
  );
}

export async function setSafeArea(page: Page, insets: Box): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets });
}

export async function waitForTwoFrames(page: Page): Promise<void> {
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
