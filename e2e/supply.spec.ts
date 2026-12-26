import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, late, openTable, six, type Moment } from "./phone/games.ts";
import { baseCut, nineInSupply, wideBase } from "./phone/supply.ts";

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

/** Seven Influences that hold in Supply and nine cards: sixteen in all. */
function crowded(game: Moment): Moment {
  const { view, events } = nineInSupply(game);
  const more = [
    "inf-quarantine",
    "inf-lunar-alliance",
    "inf-terran-embargo",
    "inf-laikas-paradise",
    "ks-inf-longevity",
    "ks-inf-blood-moon",
    "ks-inf-credit-reform",
  ].map((cardId, at) => ({ instance: `k${String(at)}`, cardId }));
  return { view: { ...view, supply: [...more, ...view.supply] }, events };
}

const supplyOf = (page: Page) => page.getByRole("region", { name: "Supply" });
const sign = (page: Page, edge: "above" | "below") =>
  supplyOf(page).getByRole("button", { name: new RegExp(` ${edge} in Supply$`) });

/** The cards of Supply that are whole in it and not under a sign or a pile, as [column, row]. */
const inView = (page: Page) =>
  supplyOf(page).evaluate((region) => {
    const edges = region.getBoundingClientRect();
    const signs = [...region.querySelectorAll('[data-edge], [data-supply="piles"]')].map((one) =>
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
          signs.every(
            (one) =>
              bottom <= one.top || top >= one.bottom || right <= one.left || left >= one.right,
          ),
      )
      .map(({ left, top }) => [Math.round(left), Math.round(top)]);
  });

/** Rules of which a part shows: they are whole or not drawn. The last pixel of a scroll is no part. */
const halfRules = (page: Page) =>
  supplyOf(page).evaluate((region) => {
    const view = region.querySelector("[data-clips]")?.getBoundingClientRect();
    if (view === undefined) throw new Error("no column");
    const over = [...region.querySelectorAll('[data-edge], [data-supply="piles"]')].map((one) =>
      one.getBoundingClientRect(),
    );
    return [...region.querySelectorAll<HTMLElement>('[data-supply="rules"]')].filter((rule) => {
      const { top, bottom, left, right } = rule.getBoundingClientRect();
      if (getComputedStyle(rule).opacity === "0") return false;
      if (bottom <= view.top || top >= view.bottom) return false;
      return (
        top < view.top - 1.5 ||
        bottom > view.bottom + 1.5 ||
        over.some(
          (one) =>
            top < one.bottom - 1.5 &&
            bottom > one.top + 1.5 &&
            left < one.right &&
            right > one.left,
        )
      );
    }).length;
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
              return [Math.round(x), Math.round(y)];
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
        // They answer your decision: the sign says so in words, for every reader.
        await expect(sign(page, "below")).toHaveText(`${String(16 - seen)} more · Draft ↓`);
        await expect(sign(page, "below")).toHaveAccessibleName(
          `${String(16 - seen)} more · Draft, below in Supply`,
        );
        expect(
          await sign(page, "below").evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBe(0);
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

    test("the piles stay in sight and in place while the cards and the rules scroll", async ({
      page,
    }) => {
      // Seven Influences, whose rules all hold, and nine cards of a new deal.
      await openTable(page, crowded(await late()));
      const piles = supplyOf(page).locator("[data-pile]");
      const boxes = () =>
        piles.evaluateAll((found) =>
          found.map((pile) => {
            const { x, y, width: wide, height: high } = pile.getBoundingClientRect();
            const top = document.elementFromPoint(x + wide / 2, y + high / 2);
            return [x, y, pile.contains(top)];
          }),
        );
      const before = await boxes();
      expect(before.map(([, , seen]) => seen)).toEqual([true, true]);
      const rules = supplyOf(page).getByRole("button", { name: /^Read / });
      const cards = supplyOf(page).locator("[data-card]");
      for (const part of [
        rules.last(),
        cards.nth(15),
        cards.nth(10),
        rules.first(),
        cards.nth(9),
      ]) {
        await part.focus();
        await page.waitForTimeout(50);
        expect(await boxes()).toEqual(before);
        // What has the focus is whole, and nothing lies over it.
        expect(
          await part.evaluate((node) => {
            const { left, right, top, bottom } = node.getBoundingClientRect();
            return [
              [left + 2, top + 2],
              [right - 2, top + 2],
              [left + 2, bottom - 2],
              [right - 2, bottom - 2],
            ].every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
          }),
        ).toBe(true);
        await expect.poll(() => halfRules(page)).toBe(0);
      }
      await expect(sign(page, "above")).toBeVisible();
    });

    test("no rule is cut by the sign", async ({ page }) => {
      await openTable(page, nineInSupply(await early()));
      expect(await halfRules(page)).toBe(0);
      const shown = await supplyOf(page).locator('[data-supply="rules"]:not([data-cut])').count();
      const below = await sign(page, "below").count();
      if (below === 0) expect(shown).toBe(2);
      else await expect(sign(page, "below")).toHaveText(shown === 1 ? "1 rule ↓" : "2 rules ↓");
    });

    test("the Discard dialog has whole cards, and a card of a pile can be read", async ({
      page,
    }) => {
      const moment = await late();
      const discard = [
        { instance: "x0", cardId: "agt-spybot-py" },
        { instance: "x1", cardId: "mod-artificial-intellect" },
      ];
      // Transparency turns the Deck up. Its top card has the longest rules.
      const deckTop = "ks-inf-blood-moon";
      await openTable(page, {
        ...moment,
        view: {
          ...moment.view,
          discard,
          discardCount: 2,
          deckTop: { instance: "x2", cardId: deckTop },
        },
      });
      /** The text of the open reader is within its column and the window. */
      const fits = async (name: string) => {
        const reader = page.getByRole("dialog", { name });
        await expect(reader).toBeVisible();
        expect(
          await reader.evaluate(
            (node) =>
              [...node.querySelectorAll("p")].filter((text) => {
                const range = document.createRange();
                range.selectNodeContents(text);
                const { right, left } = range.getBoundingClientRect();
                return right - left > 257 || right > window.innerWidth;
              }).length,
          ),
        ).toBe(0);
        const picture = await reader.locator("img").evaluate((img) => {
          const { width: wide, height: high } = img.getBoundingClientRect();
          return high / wide;
        });
        expect(picture).toBeCloseTo(2, 1);
        await page.keyboard.press("Escape");
        await expect(reader).toHaveCount(0);
      };
      for (const pile of ["deck", "discard"]) {
        await supplyOf(page).locator(`[data-pile="${pile}"] > span > button`).focus();
        await page.keyboard.press("Space");
        await fits(pile === "deck" ? "Blood Moon" : "Artificial Intellect");
      }
      await page.getByRole("button", { name: "View Discard pile" }).click();
      const dialog = page.getByRole("dialog", { name: "Discard pile" });
      const cards = dialog.locator("[data-zoom-card]");
      await expect(cards).toHaveCount(2);
      for (const card of await cards.all()) {
        const box = await card.locator("[data-rotation]").boundingBox();
        expect([box?.width, box?.height]).toEqual([90, 180]);
        // The press reaches no further than the card.
        expect(await card.evaluate((node) => getComputedStyle(node, "::after").content)).toBe(
          "none",
        );
      }
      // The newest card, which lies on top of the pile, comes first.
      await cards.first().focus();
      await page.keyboard.press("Space");
      // Escape closes the reader alone, and the pile only when no card of it is open.
      await fits("Artificial Intellect");
      await expect(dialog).toBeVisible();
      await expect(cards.first()).toBeFocused();
      // A reader under the mouse leaves the focus where it was. A closed reader waits for a movement,
      // and one jump of the mouse is none: it takes two places.
      await page.mouse.move(2, 2);
      await cards.last().hover();
      const reader = page.getByRole("dialog", { name: "Spybot.py" });
      // It lets the pointer through to the card, which holds it open.
      await expect(reader).toHaveCSS("pointer-events", "none");
      await fits("Spybot.py");
      await expect(dialog).toBeVisible();
      await expect(cards.last()).toBeFocused();
      // A press opens it to stay, with a Close that leaves the pile open.
      await cards.last().click();
      const rules = reader.getByText(/opponent's hand/);
      await rules.click();
      await reader.locator("img").click();
      await expect(reader).toBeVisible();
      // One that is longer than the window scrolls.
      await rules.evaluate((text) => (text.style.minHeight = "3000px"));
      await page.mouse.wheel(0, 400);
      await expect.poll(() => reader.evaluate((view) => view.scrollTop)).toBeGreaterThan(0);
      await reader.getByRole("button", { name: "Close" }).click();
      await expect(reader).toHaveCount(0);
      await expect(dialog).toBeVisible();
      await expect(cards.last()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole("button", { name: "View Discard pile" })).toBeFocused();
    });

    test("a Base of six players and a wide one keep their size", async ({ page }) => {
      const server = await openTable(page, await six());
      await expect.poll(() => cell(page)).toBeGreaterThanOrEqual(least - 0.5);
      expect(await baseCut(page)).toBe(0);
      server.update(wideBase(await late()));
      await expect(page.locator('[data-card="w8"]')).toBeVisible();
      // A Station that turned over on the way is flat at first.
      await expect.poll(() => cell(page)).toBeGreaterThanOrEqual(wide - 0.5);
      expect(await baseCut(page)).toBe(0);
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

test("Tab goes through Supply as it is seen: the cards, the rules, the piles", async ({ page }) => {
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
    "n9",
    "n10",
    "Read Welfare",
    "Read Moonstone Cops",
    "Deck",
    "View Discard pile",
  ]);
});

test("at 820x1180 Supply stays a strip above the Base: nine cards and the piles in one row, the rules under it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openTable(page, nineInSupply(await late()));
  const supply = await supplyOf(page).boundingBox();
  const base = await page.getByRole("region", { name: "Base", exact: true }).boundingBox();
  if (supply === null || base === null) throw new Error("no Supply or no Base");
  expect(supply.y + supply.height).toBeLessThanOrEqual(base.y);
  await expect(supplyOf(page).getByRole("heading")).toHaveCount(0);
  const tops = await supplyOf(page)
    .locator('[data-supply="card"], [data-supply="piles"]')
    .evaluateAll((parts) => parts.map((part) => Math.round(part.getBoundingClientRect().top)));
  expect(tops).toHaveLength(10);
  expect(new Set(tops).size).toBe(1);
  const rules = supplyOf(page).getByRole("button", { name: /^Read / });
  await expect(rules).toHaveCount(2);
  expect(supply.height).toBeLessThanOrEqual(160);
  await rules.last().click();
  await expect(page.getByRole("dialog", { name: "Moonstone Cops" })).toBeVisible();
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

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
]) {
  test(`a card that another player drafts out of view flies from the edge of the column at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const moment = nineInSupply(await late(), 7);
    const server = await openTable(page, moment);
    const card = await supplyOf(page).locator('[data-card="n15"]').boundingBox();
    const column = await supplyOf(page).locator("[data-clips]").boundingBox();
    if (card === null || column === null) throw new Error("no card or no column");
    const foot = column.y + column.height;
    expect(card.y).toBeGreaterThan(foot);
    await page.evaluate(() => {
      new MutationObserver((changes) => {
        for (const node of changes.flatMap(({ addedNodes }) => [...addedNodes])) {
          if (!(node instanceof HTMLElement) || node.dataset["motionGhost"] === undefined) continue;
          const { left, top, height: high } = node.style;
          document.body.dataset["flight"] = [left, top, high].map(Number.parseFloat).join(" ");
        }
      }).observe(document.body, { childList: true });
    });
    const { view } = moment;
    const events = [
      { type: "card_drafted", seat: 1, card: view.supply[15], text: "Player 2 drafted a card." },
    ] as typeof moment.events;
    server.update({ view: { ...view, supply: view.supply.slice(0, 15) }, events });
    await expect(page.locator("body")).toHaveAttribute("data-flight", /./);
    const flight = (await page.locator("body").getAttribute("data-flight")) ?? "";
    const [left, top, high] = flight.split(" ").map(Number);
    expect(left).toBeCloseTo(card.x, 0);
    expect(top + high).toBeCloseTo(foot, 0);
  });
}
