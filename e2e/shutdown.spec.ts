import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { startServer, type RunningServer } from "../src/server/http.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import { showPane, showTable, tableView, touchAndHold, waitForTwoFrames } from "./mobile/table.ts";

// This spec shuts a server down, so it starts its own in this process, as
// base-path.spec.ts does. It never touches the server the other specs share.
let server: RunningServer;
let logs: string;

test.beforeAll(async () => {
  logs = mkdtempSync(join(tmpdir(), "lunar-e2e-shutdown-"));
  server = await startServer({
    port: 0,
    host: "127.0.0.1",
    botDelayMs: 600_000,
    log: () => {},
    logs: { directory: logs },
  });
});

test.afterAll(async () => {
  await server.close();
  rmSync(logs, { recursive: true, force: true });
});

test("a player at the table is told that the server restarted and can start again", async ({
  page,
}) => {
  await page.goto(`http://127.0.0.1:${String(server.port)}/`);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  await page.getByRole("spinbutton", { name: "Players", exact: true }).fill("2");
  await page.getByRole("spinbutton", { name: "Non-human players" }).fill("1");
  await page.getByRole("button", { name: "Create game" }).click();
  await expect(page.getByRole("region", { name: "Table" })).toBeVisible();

  expect(await server.shutdown({ signal: "test" })).toEqual({ deadlineHit: false });

  await expect(
    page.getByText("The server restarted. This game has ended. Start a new game from the lobby."),
  ).toBeVisible();
  await expect(page.getByText("Reconnecting")).toHaveCount(0);
  // The table stays on screen, locked, and the one control left has the focus.
  await expect(page.getByRole("region", { name: "Table" })).toBeVisible();
  const again = page.getByRole("button", { name: "Start again" });
  await expect(again).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
  await expect(again).toHaveCount(0);
});

// These answer the socket themselves: the server of the test above is gone.
// In a window that draws the footer: on a phone table Start again is the one stop.
test("a restart under a choice leaves the Tab key to Start again and the links", async ({
  page,
}) => {
  const options = ["Now", "Later"].map((label, i) => ({ id: String(i), label, card: "h0" }));
  const pending = { id: "choice", seat: 0, kind: "choose_one", options };
  const { socket } = await showTable(page, tableView(2, { pending }));
  await expect(page.getByRole("button", { name: "Now" })).toBeFocused();
  socket.send(JSON.stringify({ type: "server.restart" }));
  const again = page.getByRole("button", { name: "Start again" });
  await expect(again).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("footer :focus")).toHaveCount(1);
  await page.keyboard.press("Shift+Tab");
  await expect(again).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
});

test("a restart under a Build leaves its preview as it is", async ({ page }) => {
  const { hand, pending } = buildView();
  const { sent, socket } = await showTable(page, tableView(2, { hand, pending }));
  await page.getByRole("button", { name: "Build Depot" }).click();
  await page.getByRole("button", { name: "Place Depot at 1,0" }).click();
  const preview = page.locator("[data-offer-preview]");
  await page.keyboard.press("r");
  await expect(preview).toHaveAttribute("data-turns", "2");
  socket.send(JSON.stringify({ type: "server.restart" }));
  const again = page.getByRole("button", { name: "Start again" });
  await expect(again).toBeFocused();
  for (const key of ["r", "Escape"]) {
    await page.keyboard.press(key);
    await waitForTwoFrames(page);
    await expect.soft(preview, key).toHaveAttribute("data-turns", "2", { timeout: 1000 });
  }
  await expect(again).toBeFocused();
  expect(sent.filter(({ type }) => type === "game.decide")).toEqual([]);
});

test.describe("a card that answers is open when the connection goes", () => {
  test.use(DEVICES.filter(({ name }) => name === "390x844")[0].options);

  const showDraft = async (page: Page) => {
    const options = [{ id: "s0", label: "Draft Depot", card: "s0" }];
    const pending = { id: "d4", seat: 0, kind: "draft", options };
    const connection = await showTable(page, tableView(2, { pending }));
    await showPane(page, "Supply");
    const card = page.getByRole("button", { name: "Draft Depot" });
    return { ...connection, card, view: page.getByRole("dialog", { name: "Depot" }) };
  };
  const openCard = async (page: Page) => {
    const { card, view, ...connection } = await showDraft(page);
    await card.tap();
    await expect(view.getByRole("button", { name: "Draft Depot" })).toBeVisible();
    return { ...connection, view };
  };

  test("a restart closes it and Start again has the focus", async ({ page }) => {
    const { sent, socket, view } = await openCard(page);
    socket.send(JSON.stringify({ type: "server.restart" }));
    const again = page.getByRole("button", { name: "Start again" });
    await expect(again).toBeFocused();
    await expect(view).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(page.locator("[inert] :focus, [role=dialog] :focus")).toHaveCount(0);
    // The finger that was about to press the button of the view.
    await page.touchscreen.tap(195, 700);
    await waitForTwoFrames(page);
    expect(sent.filter(({ type }) => type === "game.decide")).toEqual([]);
    await again.tap();
    await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
  });

  test("a drop closes it, and it stays closed when the game is back", async ({ page }) => {
    const { sent, socket, view } = await openCard(page);
    await socket.close({ code: 1001 });
    await expect(view).toHaveCount(0);
    await expect.poll(() => sent.filter(({ type }) => type === "hello")).toHaveLength(2);
    await expect(page.getByText("Reconnecting")).toHaveCount(0);
    await waitForTwoFrames(page);
    await expect(view).toHaveCount(0);
    await page.getByRole("button", { name: "Draft Depot" }).tap();
    await expect(view).toBeVisible();
  });

  test("a finger held on a card through a short drop does not open it", async ({ page }) => {
    const { sent, socket, card, view } = await showDraft(page);
    const box = await card.boundingBox();
    if (box === null) throw new Error("the card is not drawn");
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const lift = await touchAndHold(page, middle);
    await socket.close({ code: 1001 });
    await expect.poll(() => sent.filter(({ type }) => type === "hello")).toHaveLength(2);
    await expect(page.locator("fieldset[inert]")).toHaveCount(0);
    // Longer than a held touch needs.
    await page.waitForTimeout(600);
    await expect(view).toHaveCount(0);
    await lift();
    await waitForTwoFrames(page);
    await expect(view).toHaveCount(0);
    expect(sent.filter(({ type }) => type === "game.decide")).toEqual([]);
    await card.tap();
    await expect(view).toBeVisible();
  });
});
