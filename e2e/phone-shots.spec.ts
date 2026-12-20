import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, late, openTable, six, waitingOn, type Moment } from "./phone/games.ts";

// The pictures a reviewer judges each row of docs/working/mobile-take2/plan.md by. They are
// evidence for one review, not a baseline: nothing compares them. They are written to
// test-results/phone-shots/<game>-<screen>-<size>.png.

const SIZES = [
  [360, 640],
  [390, 664],
  [390, 844],
  [844, 390],
] as const;

const FOLDER = "test-results/phone-shots";

interface Game {
  readonly name: string;
  readonly moment: Moment;
  /** The opponent whose Base the second picture shows. */
  readonly opponent: string;
}

let games: readonly Game[];
test.beforeAll(async () => {
  const lateGame = await late();
  games = [
    { name: "early", moment: await early(), opponent: "Bea" },
    { name: "late", moment: lateGame, opponent: "Cy" },
    { name: "six", moment: await six(), opponent: "Eve" },
  ];
  mkdirSync(FOLDER, { recursive: true });
});

async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await page.screenshot({ path: `${FOLDER}/${name}.png` });
}

for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the three games, your Base and an opponent's, at ${size}`, async ({ page }) => {
      const first = games[0];
      const server = await openTable(page, first.moment);
      for (const game of games) {
        const seat = game.moment.view.players.findIndex(({ name }) => name === game.opponent);
        server.update(game.moment);
        const yours = page.getByRole("tab", { name: /^Ann/ });
        await yours.tap();
        await expect(page.getByRole("tab")).toHaveCount(game.moment.view.players.length);
        await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
        await shoot(page, `${game.name}-your-base-${size}`);
        server.update(waitingOn(game.moment, seat));
        await page.getByRole("tab", { name: new RegExp(`^${game.opponent}`) }).tap();
        await expect(page.getByRole("heading", { level: 2 })).toHaveText(`${game.opponent}’s Base`);
        await shoot(page, `${game.name}-opponent-base-${size}`);
      }
    });
  });
}

/** Two fingers spread on the stage's centre, as a person zooms in. */
async function pinch(page: Page): Promise<void> {
  const box = await page.getByTestId("phone-stage").boundingBox();
  if (box === null) throw new Error("the stage is not drawn");
  const cdp = await page.context().newCDPSession(page);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const at = (gap: number) => [
    { x: x - gap / 2, y, id: 1 },
    { x: x + gap / 2, y, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(60) });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(60 + step * 10),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

for (const [width, height] of [
  [360, 640],
  [390, 844],
] as const) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} zoomed`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the late game zoomed, with Fit in the header, at ${size}`, async ({ page }) => {
      await openTable(page, games[1].moment);
      await pinch(page);
      await expect(page.getByRole("button", { name: "Fit" })).toBeVisible();
      await shoot(page, `late-zoomed-${size}`);
    });
  });
}
