import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { exchange, flip, steal, target } from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import {
  building,
  ended,
  late,
  longNames,
  openTable,
  six,
  waitingOn,
  type FakeServer,
  type Moment,
} from "./phone/games.ts";
import { nineInSupply } from "./phone/supply.ts";

// The desktop table under a browser zoom of 200 % and 400 % (WCAG 1.4.4 and 1.4.10). A zoomed
// window is a smaller one in CSS pixels, so these windows stand for it: there the table is one
// column, and the page scrolls down only.

const ZOOMED = [
  // 1440x900 at 200 %, 1280x1024 at 200 % and both at 400 %.
  { width: 720, height: 450 },
  { width: 640, height: 512 },
  { width: 360, height: 225 },
  { width: 320, height: 256 },
];

// A card that moves is hidden for a moment and takes no focus.
test.use({ contextOptions: { reducedMotion: "reduce" } });

const table = (page: Page) => page.getByRole("region", { name: "Table" });
const decision = (page: Page) => page.getByRole("region", { name: /decision$/i });

/** The choices the page sent. */
const choices = (server: FakeServer) =>
  (server.sent as readonly { type: string; option?: string }[])
    .filter(({ type }) => type === "game.decide")
    .map(({ option }) => option);

/** What reaches out of the window at its side, or lies on the page wider than it. */
const tooWide = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    const out = [...document.querySelectorAll("button, a, p, b, h2, h3, img, [role=group]")].filter(
      (element) => {
        // A Base clips what it is moved past.
        if (element.closest("[data-scale]") !== null) return false;
        const { left, right, width } = element.getBoundingClientRect();
        return width > 0 && (left < -0.5 || right > clientWidth + 0.5);
      },
    );
    return [
      ...(scrollWidth > clientWidth ? [`the page is ${String(scrollWidth)} px wide`] : []),
      ...out.map((element) => element.outerHTML.slice(0, 160)),
    ];
  });

/** Tab goes through every control, and each that gets the focus can be seen: returns the faults. */
async function hiddenStops(page: Page): Promise<{ stops: number; hidden: string[] }> {
  const count = await page.locator("button:enabled, a[href], [tabindex='0']").count();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo(0, 0);
  });
  const hidden: string[] = [];
  const seen = new Set<string>();
  for (let press = 0; press < count; press += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const element = document.activeElement;
      if (element === null || element === document.body) return null;
      const all = [...document.querySelectorAll("*")];
      const box = element.getBoundingClientRect();
      const top = Math.max(box.top, 0);
      const bottom = Math.min(box.bottom, innerHeight);
      const [x, y] = [box.left + box.width / 2, (top + bottom) / 2];
      const hit = bottom - top < 8 ? null : document.elementFromPoint(x, y);
      const shown = hit !== null && (element.contains(hit) || hit.contains(element));
      return { id: String(all.indexOf(element)), shown, html: element.outerHTML.slice(0, 160) };
    });
    if (at === null) continue;
    seen.add(at.id);
    if (!at.shown) hidden.push(at.html);
  }
  return { stops: seen.size, hidden };
}

const toFoot = (page: Page) =>
  page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });

/** A hand of twenty cards. */
function twenty({ view, events }: Moment): Moment {
  const hand = Array.from({ length: 20 }, (_, at) => ({
    ...view.hand[at % view.hand.length],
    instance: `t${String(at)}`,
  }));
  return { view: { ...view, hand }, events };
}

for (const { width, height, column } of [
  { width: 767, height: 1180, column: true },
  { width: 768, height: 900, column: false },
  { width: 1023, height: 899, column: true },
  { width: 1023, height: 900, column: false },
  { width: 1024, height: 613, column: true },
  { width: 1024, height: 614, column: false },
  { width: 1440, height: 480, column: true },
  { width: 1180, height: 750, column: false },
  { width: 820, height: 1180, column: false },
]) {
  const size = `${String(width)}x${String(height)}`;
  test(`the table ${column ? "is one column that scrolls" : "fits the window"} at ${size}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openTable(page, await late());
    await expect(page.locator("[data-column]")).toHaveCount(column ? 1 : 0);
    const scrolls = await page.evaluate(
      () => document.documentElement.scrollHeight > document.documentElement.clientHeight,
    );
    expect(scrolls).toBe(column);
    expect(await tooWide(page)).toEqual([]);
  });
}

for (const { width, height } of ZOOMED) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } });

    test("every kind of decision stays at the top, takes half of the window at most and nothing is too wide", async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const [game, crowd] = [await late(), await six()];
      const server = await openTable(page, game);
      const moments: readonly (readonly [string, Moment])[] = [
        ["late", game],
        ["waiting", longNames(waitingOn(game, 2))],
        ["twenty cards", twenty(game)],
        ["thirteen in Supply", nineInSupply(game, 4)],
        ["six targets", longNames(target(crowd))],
        ["six Stations", longNames(flip(crowd, "any"))],
        ["exchange", longNames(exchange(crowd))],
        ...everyKind(game).map(({ kind, moment }) => [kind, longNames(moment)] as const),
      ];
      for (const [name, moment] of moments) {
        server.update(moment);
        const { pending } = moment.view;
        await expect(decision(page), name).toHaveAttribute("data-kind", pending?.kind ?? "");
        await expect(decision(page), name).toHaveAccessibleName(
          pending?.seat === 0 ? "Your decision" : "Decision",
        );
        await toFoot(page);
        const bar = await decision(page).boundingBox();
        expect(bar?.y, name).toBe(0);
        expect(bar?.height, name).toBeLessThanOrEqual(height / 2 + 0.5);
        expect(await tooWide(page), name).toEqual([]);
      }
    });

    test("the parts lie in the order of the keyboard, and the focus is never hidden", async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const server = await openTable(page, await late());
      const tops = await table(page).evaluate((root) =>
        [...root.querySelectorAll("section")].map((part) => part.getBoundingClientRect().top),
      );
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      const { stops, hidden } = await hiddenStops(page);
      expect(hidden).toEqual([]);
      expect(stops).toBeGreaterThan(20);
      // The buttons at the foot after the game cover no focus either.
      server.update(ended(await six()));
      await page.getByRole("button", { name: "Explore the table" }).press("Enter");
      await expect(page.getByRole("button", { name: "Back to lobby" })).toBeInViewport();
      expect((await hiddenStops(page)).hidden).toEqual([]);
    });

    test("a Draft, a Build, a Flip and a Steal by the mouse", async ({ page }) => {
      test.setTimeout(60_000);
      const [game, crowd] = [await late(), await six()];
      const server = await openTable(page, game);
      const bar = decision(page);
      /** For a moment after a choice a pointer answers nothing. */
      const next = async (moment: Moment) => {
        server.update(moment);
        await expect(bar).toHaveAttribute("data-kind", moment.view.pending?.kind ?? "");
        await expect(page.locator("[data-arming]")).toHaveCount(0);
      };

      const draft = everyKind(game).find(({ kind }) => kind === "draft");
      if (draft === undefined) throw new Error("no Draft");
      await next(draft.moment);
      // From the foot of the page, where the last choice may have left it.
      await toFoot(page);
      await bar.getByRole("button", { name: "Go to Supply" }).click();
      const card = page.locator('section[aria-label="Supply"] [data-decision-option]').first();
      await expect(card).toBeInViewport({ ratio: 1 });
      await expect(card).toBeFocused();
      await card.click();
      await expect.poll(() => choices(server).length).toBe(1);

      await next(await building());
      await toFoot(page);
      await bar.getByRole("button", { name: "Go to your hand" }).click();
      await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
      const place = page.getByRole("button", { name: /^Place / }).first();
      await expect(place).toBeInViewport();
      await expect(bar.getByRole("button", { name: /^Go to/ })).toHaveCount(0);
      await place.click();
      await bar.getByRole("button", { name: /^Confirm/ }).click();
      await expect.poll(() => choices(server).length).toBe(2);

      await next(longNames(flip(crowd, 2)));
      await bar.getByRole("button", { name: "Go to the players" }).click();
      const opponents = page.getByRole("region", { name: "Opponents" });
      await expect(opponents.getByRole("button", { name: /^Bea .*Station/ })).toBeFocused();
      for (const name of [/^Bea .*Station/, /^Eve .*Station/])
        await opponents.getByRole("button", { name }).click();
      await bar.getByRole("button", { name: /^Flip/ }).click();
      await expect.poll(() => choices(server).length).toBe(3);

      await next(steal(game));
      await toFoot(page);
      await bar.getByRole("button", { name: "Go to the Base" }).click();
      const module = page.getByRole("button", { name: /^Steal / }).first();
      await expect(module).toBeFocused();
      await expect(module).toBeInViewport();
      await module.click();
      await expect.poll(() => choices(server).length).toBe(4);
    });

    test("a Build by the keyboard: each step is in view", async ({ page }) => {
      const server = await openTable(page, await building());
      await decision(page).getByRole("button", { name: "Go to your hand" }).press("Enter");
      await expect(page.locator(":focus")).toHaveAttribute("data-decision-option", "");
      await page.keyboard.press("Enter");
      await expect(page.locator(":focus")).toHaveAttribute("data-offer-cell", /./);
      await expect(page.locator(":focus")).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press("Enter");
      await expect(page.locator(":focus")).toHaveAttribute("data-offer-preview", "");
      await expect(page.locator(":focus")).toBeInViewport({ ratio: 0.5 });
      await decision(page)
        .getByRole("button", { name: /^Confirm/ })
        .press("Enter");
      await expect.poll(() => choices(server).length).toBe(1);
    });
  });
}

test.describe("over the Base at 720x450", () => {
  test.use({ viewport: { width: 720, height: 450 } });

  test("the wheel scrolls the page, and the buttons enlarge the cards", async ({ page }) => {
    await openTable(page, await late());
    const base = page.getByRole("region", { name: "Base", exact: true });
    const area = base.getByTestId("base-viewport");
    const scale = await area.getAttribute("data-scale");
    await area.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    expect(await area.getAttribute("data-scale")).toBe(scale);
    await base.getByRole("button", { name: "Zoom in" }).click();
    expect(Number(await area.getAttribute("data-scale"))).toBeGreaterThan(Number(scale));
  });

  test("a press on another player's Base brings it into view", async ({ page }) => {
    await openTable(page, await late());
    await page.getByRole("button", { name: "View Cy's Base" }).click();
    await expect(page.getByText("Cy's Base", { exact: true })).toBeInViewport({ ratio: 1 });
    const area = page
      .getByRole("region", { name: "Base", exact: true })
      .getByTestId("base-viewport");
    await expect(area).toBeFocused();
    await expect(area).toBeInViewport({ ratio: 0.9 });
  });
});
