import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, type Moment } from "./phone/games.ts";
import { openHeld } from "./server.ts";
import { strip } from "./strip.ts";

// The moments of the table as strips of frames (docs/working/visuals/plan.md), for a reviewer:
// `npm run shots:motion`. They are evidence for one review, not a baseline.

const DESK = { width: 1440, height: 900 };

/** The box around the counters of `seats`, with room for what rises and falls from them. */
async function around(page: Page, seats: readonly number[], room = 60) {
  const boxes = await Promise.all(
    seats.map(async (seat) => {
      const box = await page
        .locator(`[data-seat="${String(seat)}"]`)
        .first()
        .boundingBox();
      if (box === null) throw new Error(`no counters of seat ${String(seat)}`);
      return box;
    }),
  );
  const left = Math.max(0, Math.min(...boxes.map(({ x }) => x)) - room);
  const top = Math.max(0, Math.min(...boxes.map(({ y }) => y)) - room);
  const right = Math.max(...boxes.map(({ x, width }) => x + width)) + room;
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height)) + room;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The player of this browser has switched the fancy visuals on. */
const fancy = (page: Page) =>
  page.addInitScript(() => {
    window.localStorage.setItem("lunar-base.fancy", "on");
  });

/** `moment` once more, with `events` as its news. */
const then = ({ view }: Moment, events: Moment["events"]): Moment => ({ view, events });

test("credits fall from the player who pays and rise to the one who gains", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const server = await openHeld(page, moment);
  const file = await strip(page, "credits", {
    clip: await around(page, [1, 2]),
    frames: 8,
    every: 140,
    start: () => {
      server.update(
        then(moment, [
          { type: "credits_changed", seat: 1, delta: -2, credits: 1, text: "Bea lost 2 credits." },
          { type: "credits_changed", seat: 2, delta: 1, credits: 4, text: "Cy gained 1 credit." },
        ]),
      );
    },
  });
  expect(file).toContain("credits-1440.png");
  // The last frame is the table at rest again.
  await expect(page.locator("[data-credit-float]")).toHaveCount(0);
});
