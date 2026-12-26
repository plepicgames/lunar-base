// The one stand-in for the game server: it shows a page any moment of a game, and keeps what the
// page sends.

import type { Page, WebSocketRoute } from "@playwright/test";
import type { ClientMessage, ErrorCode, LobbyGame } from "../src/protocol/messages.ts";
import { expect } from "./fixtures.ts";
import type { Moment } from "./phone/games.ts";
import { clock } from "./phone/touch.ts";

export interface FakeServer {
  /** Everything the page sent, in order. */
  readonly sent: ClientMessage[];
  /** The choices among them. */
  readonly decided: () => { decision: string; option: string }[];
  /** Sends the next update of the game, or of another game, as the server does after a choice. */
  readonly update: (moment: Moment, game?: string) => void;
  /** The player has no game now: the lobby with `games`, or the game among them they wait in. */
  readonly lobby: (games: readonly LobbyGame[]) => void;
  /** Refuses the last choice. */
  readonly refuse: (code: ErrorCode) => void;
  /** Closes the socket, as a phone's lock screen does; the page's reconnect is held unanswered. */
  readonly drop: () => void;
  /** Answers the held reconnect with the latest moment. */
  readonly restore: () => void;
}

/** Opens the table on `moment` with a stand-in for the server, and waits for its images. */
export async function openTable(page: Page, moment: Moment, query = ""): Promise<FakeServer> {
  const server = await standIn(page, moment);
  await page.goto(`./${query}`);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  // By the mouse: after a finger the table would take no touch at first (settling.ts).
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  // The plain table has no layout.
  const table = query === "?plain=1" ? 'section[aria-label="Table"]' : "[data-layout]";
  await expect(page.locator(table)).toBeAttached();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  return server;
}

/** The table with the page's clock held still: a wait is exact and takes no real time. */
export async function openHeld(page: Page, moment: Moment): Promise<FakeServer> {
  await clock.hold(page);
  const server = await openTable(page, moment);
  await clock.still(page);
  return server;
}

/** Opens the Name screen with a stand-in for the server that has `games` open and none of yours. */
export async function openLobby(page: Page, games: readonly LobbyGame[]): Promise<FakeServer> {
  const server = await standIn(page, games);
  await page.goto("./");
  await expect(page.getByRole("button", { name: "Enter the lobby" })).toBeEnabled();
  return server;
}

/** The stand-in: it greets a player with `first`, a game of theirs or the open games. */
async function standIn(page: Page, first: Moment | readonly LobbyGame[]): Promise<FakeServer> {
  const sent: ClientMessage[] = [];
  const open: { socket?: WebSocketRoute; held?: WebSocketRoute } = {};
  let latest = first;
  let dropped = false;
  let seq = 1;
  const message = (now: Moment | readonly LobbyGame[], game = "g1") =>
    JSON.stringify(
      "view" in now
        ? { type: "game.update", game, seq: seq++, ...now }
        : { type: "lobby.state", games: now },
    );
  const token = "0123456789abcdef0123456789abcdef";
  const greet = (socket: WebSocketRoute) => {
    socket.send(JSON.stringify({ type: "welcome", protocol: 1, token, name: "Ann", jev: false }));
    socket.send(message(latest));
  };
  await page.routeWebSocket("**/ws", (socket) => {
    open.socket = socket;
    socket.onMessage((raw) => {
      const received = JSON.parse(String(raw)) as ClientMessage;
      sent.push(received);
      if (received.type !== "hello") return;
      if (dropped) open.held = socket;
      else greet(socket);
    });
  });
  return {
    sent,
    decided: () =>
      sent.flatMap((message) =>
        message.type === "game.decide"
          ? [{ decision: message.decision, option: message.option }]
          : [],
      ),
    update: (next, game) => {
      latest = next;
      open.socket?.send(message(next, game));
    },
    lobby: (games) => {
      latest = games;
      open.socket?.send(message(games));
    },
    refuse: (code) => {
      open.socket?.send(JSON.stringify({ type: "error", code, message: "Not now." }));
    },
    drop: () => {
      dropped = true;
      void open.socket?.close();
    },
    restore: () => {
      dropped = false;
      if (open.held !== undefined) greet(open.held);
    },
  };
}
