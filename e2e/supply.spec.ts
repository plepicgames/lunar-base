import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, late, openTable, six } from "./phone/games.ts";
import { nineInSupply, wideBase } from "./phone/supply.ts";

// From 1024 px wide Supply is a column beside the Base. Nine cards are in view in every window, and
// what is out of view is announced. The Base keeps its least size, also a wide one.

/** The least short side of a card: six players' Base, and a Base of nine cells by three. */
const WINDOWS = [
  { width: 1024, height: 768, columns: 2, six: 43, wide: 51 },
  { width: 1280, height: 720, columns: 3, six: 40, wide: 65 },
  { width: 1366, height: 768, columns: 3, six: 46, wide: 73 },
  { width: 1440, height: 900, columns: 3, six: 40, wide: 74 },
  { width: 1920, height: 1080, columns: 3, six: 66, wide: 110 },
  { width: 2560, height: 1440, columns: 3, six: 117, wide: 135 },
  { width: 1180, height: 820, columns: 2, six: 35, wide: 63 },
];

const supplyOf = (page: Page) => page.getByRole("region", { name: "Supply" });
const sign = (page: Page, edge: "above" | "below") =>
  supplyOf(page).getByRole("button", { name: new RegExp(` ${edge} in Supply$`) });

/** The cards of Supply that are whole in it and not under a sign, as [column, row]. */
const inView = (page: Page) =>
  supplyOf(page).evaluate((region) => {
    const edges = region.getBoundingClientRect();
    const signs = [...region.querySelectorAll("[data-edge]")].map((one) =>
      one.getBoundingClientRect(),
    );
    return [...region.querySelectorAll("[data-card]")]
      .map((card) => card.getBoundingClientRect())
      .filter(
        ({ top, bottom, left, right }) =>
          top >= edges.top &&
          bottom <= edges.bottom &&
          left >= edges.left &&
          right <= edges.right &&
          signs.every((one) => bottom <= one.top || top >= one.bottom),
      )
      .map(({ left, top }) => [Math.round(left), Math.round(top)]);
  });

const overflow = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
    return [scrollWidth - clientWidth, scrollHeight - clientHeight];
  });

const cell = async (page: Page) => {
  const card = await page
    .getByRole("region", { name: "Base", exact: true })
    .getByTestId("base-card")
    .first()
    .boundingBox();
  return Math.min(card?.width ?? 0, card?.height ?? 0);
};

for (const { width, height, columns, six: least, wide } of WINDOWS) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } });

    test("nine cards are in view, left to right and then down, and the Base stands still", async ({
      page,
    }) => {
      const server = await openTable(page, await late());
      const area = page.getByTestId("base-viewport").first();
      const before = await area.boundingBox();
      const piles = () =>
        supplyOf(page)
          .locator("[data-pile] img")
          .evaluateAll((found) =>
            found.map((pile) => {
              const { x, y } = pile.getBoundingClientRect();
              return [x, y];
            }),
          );
      const places = await piles();
      server.update(nineInSupply(await early()));
      await expect(page.getByText("Draft a card.")).toBeVisible();
      const cards = await inView(page);
      expect(cards).toHaveLength(9);
      expect(new Set(cards.map(([left]) => left)).size).toBe(columns);
      expect(new Set(cards.slice(0, columns).map(([, top]) => top)).size).toBe(1);
      expect(cards).toEqual([...cards].sort(([x, y], [a, b]) => y - b || x - a));
      expect(await area.boundingBox()).toEqual(before);
      expect(await piles()).toEqual(places);
      for (const pile of ["Deck", "Discard"])
        await expect(supplyOf(page).getByLabel(new RegExp(`^${pile} \\d+ cards$`))).toBeInViewport({
          ratio: 1,
        });
      expect(await overflow(page)).toEqual([0, 0]);
    });

    test("a card out of view is announced, and a press on the sign brings it", async ({ page }) => {
      const moment = nineInSupply(await late(), 7);
      const server = await openTable(page, moment);
      const count = async () =>
        Number((await sign(page, "below").textContent())?.match(/\d+/)?.[0]);
      const seen = (await inView(page)).length;
      expect(seen).toBeGreaterThanOrEqual(9);
      if (seen < 16) {
        expect(await count()).toBe(16 - seen);
        // It answers your decision, so the sign has the colour of the cards that do.
        await expect(sign(page, "below")).toHaveAttribute("data-offered", "");
        await expect(sign(page, "above")).toHaveCount(0);
        await expect(async () => {
          if ((await sign(page, "below").count()) > 0)
            await sign(page, "below").click({ timeout: 200 });
          await expect(sign(page, "below")).toHaveCount(0, { timeout: 100 });
        }).toPass();
        await expect(sign(page, "above")).toBeVisible();
      }
      // The keyboard brings a card into view, clear of the sign.
      for (const at of [15, 0]) {
        const card = supplyOf(page).locator("[data-card]").nth(at);
        await card.focus();
        await expect
          .poll(async () => {
            const box = await card.boundingBox();
            return (await inView(page)).some(
              ([x, y]) => x === Math.round(box?.x ?? -1) && y === Math.round(box?.y ?? -1),
            );
          })
          .toBe(true);
      }
      expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
      const last = moment.view.supply[15].instance;
      await supplyOf(page).locator(`[data-card="${last}"]`).click();
      await expect
        .poll(() => server.sent.filter(({ type }) => type === "game.decide"))
        .toMatchObject([{ option: last }]);
    });

    test("the rules of an Influence take two lines and open its card, which answers nothing", async ({
      page,
    }) => {
      const server = await openTable(page, nineInSupply(await late()));
      const rules = supplyOf(page).getByRole("button", { name: /^Read Welfare: Drafting/ });
      await rules.scrollIntoViewIfNeeded();
      const [high, line] = await rules.evaluate((button) => [
        button.getBoundingClientRect().height,
        Number.parseFloat(getComputedStyle(button).lineHeight),
      ]);
      expect(high).toBeLessThanOrEqual(2 * line + 1);
      await rules.click();
      const card = page.getByRole("dialog", { name: "Welfare" });
      await expect(card).toContainText("Bases need 6 different Achievements to win");
      await page.keyboard.press("Escape");
      await expect(card).toHaveCount(0);
      await expect(rules).toBeFocused();
      expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
    });

    test("a Base of six players and a wide one keep their size", async ({ page }) => {
      const server = await openTable(page, await six());
      await expect.poll(() => cell(page)).toBeGreaterThanOrEqual(least - 0.5);
      server.update(wideBase(await late()));
      await expect(page.locator('[data-card="w8"]')).toBeVisible();
      // A Station that turned over on the way is flat at first.
      await expect.poll(() => cell(page)).toBeGreaterThanOrEqual(wide - 0.5);
      expect(await overflow(page)).toEqual([0, 0]);
    });

    test("the buttons of the Base cover no card of it", async ({ page }) => {
      const server = await openTable(page, await early());
      for (const moment of [await early(), await late(), wideBase(await late())]) {
        server.update(moment);
        const area = await page.getByTestId("base-viewport").first().boundingBox();
        const base = page.getByRole("region", { name: "Base", exact: true });
        const names = ["Zoom in", "Zoom out", "Fit Base"];
        const other = base.getByRole("button", { name: /^Look at the other side/ });
        for (const button of [
          ...names.map((name) => base.getByRole("button", { name })),
          ...(await other.all()),
        ]) {
          const box = await button.boundingBox();
          if (box === null || area === null) throw new Error("no button or no Base");
          expect(box.y + box.height).toBeLessThanOrEqual(area.y);
        }
      }
    });
  });
}

test("Tab goes through Supply as it is seen: nine cards, the piles, the rest, the rules", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTable(page, nineInSupply(await late(), 2));
  await supplyOf(page).locator("[data-card]").nth(8).focus();
  const names: string[] = [];
  for (let press = 0; press < 6; press += 1) {
    await page.keyboard.press("Tab");
    names.push(
      await page.evaluate(() => {
        const button = document.activeElement;
        if (button === null) return "";
        return button.getAttribute("data-card") ?? button.getAttribute("aria-label") ?? "Deck";
      }),
    );
  }
  expect(names.map((name) => name.replace(/:.*/, ""))).toEqual([
    "Deck",
    "View Discard pile",
    "n9",
    "n10",
    "Read Welfare",
    "Read Moonstone Cops",
  ]);
});

test("at 820x1180 Supply stays a strip above the Base, with the rules under their card", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openTable(page, nineInSupply(await late()));
  const supply = await supplyOf(page).boundingBox();
  const base = await page.getByRole("region", { name: "Base", exact: true }).boundingBox();
  if (supply === null || base === null) throw new Error("no Supply or no Base");
  expect(supply.y + supply.height).toBeLessThanOrEqual(base.y);
  await expect(supplyOf(page).getByRole("heading")).toHaveCount(0);
  await expect(supplyOf(page).getByRole("button", { name: /^Read / })).toHaveCount(0);
  await expect(supplyOf(page).getByText(/^Stealing Modules is FORBIDDEN$/)).toBeVisible();
});

test("a drafted card flies from its place in the column to your hand, a drawn one from the Deck", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const moment = nineInSupply(await late());
  const server = await openTable(page, moment);
  const from = await supplyOf(page).locator('[data-card="n5"]').boundingBox();
  const deck = await supplyOf(page).locator('[data-pile="deck"]').boundingBox();
  if (from === null || deck === null) throw new Error("no card or no Deck");
  // The first place each picture is drawn at, before the browser moves it.
  await page.evaluate(() => {
    const starts: Record<string, [number, number]> = {};
    (window as unknown as { starts: typeof starts }).starts = starts;
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const drawn = target as HTMLElement;
        const id = drawn.parentElement?.getAttribute("data-card") ?? "";
        const by = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(drawn.style.transform);
        if (by === null || id === "" || id in starts) continue;
        const { left, top } = drawn.parentElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
        starts[id] = [left + Number(by[1]), top + Number(by[2])];
      }
    }).observe(document.body, { attributes: true, attributeFilter: ["style"], subtree: true });
  });
  const { view } = moment;
  const drawn = { instance: "n99", cardId: "mod-depot" };
  server.update({
    view: {
      ...view,
      pending: null,
      supply: view.supply.filter(({ instance }) => instance !== "n5"),
      hand: [...view.hand, view.supply[5], drawn],
    },
    events: [
      { type: "card_drafted", seat: 0, card: view.supply[5], text: "Player 1 drafted a card." },
      { type: "card_drawn", seat: 0, card: drawn, text: "Player 1 drew a card." },
    ] as typeof moment.events,
  });
  const starts = () =>
    page.evaluate(() => (window as unknown as { starts: Record<string, number[]> }).starts);
  await expect.poll(async () => Object.keys(await starts()).sort()).toEqual(["n5", "n99"]);
  const found = await starts();
  for (const [id, box] of [
    ["n5", from],
    ["n99", deck],
  ] as const) {
    expect(Math.abs(found[id][0] - box.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(found[id][1] - box.y)).toBeLessThanOrEqual(1);
  }
});
