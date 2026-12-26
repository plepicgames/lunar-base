import type { Locator, Page } from "@playwright/test";
import { cardLabel } from "../src/client/cards/Card.tsx";
import { expect, test } from "./fixtures.ts";
import {
  chooseOne,
  defence,
  defer,
  exchange,
  flip,
  order,
  steal,
  target,
} from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import {
  building,
  ended,
  late,
  longNames,
  openLobby,
  openTable,
  six,
  threeOrbs,
  waitingOn,
  wideNames,
  type FakeServer,
  type Moment,
} from "./phone/games.ts";
import { nineInSupply, tenModules } from "./phone/supply.ts";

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

/** The choices the page sent: the decision and the option of each. */
const choices = (server: FakeServer) =>
  (server.sent as readonly { type: string; decision?: string; option?: string }[])
    .filter(({ type }) => type === "game.decide")
    .map(({ decision: asked, option }) => [asked, option]);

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

/** Tab goes through every control in the order of the page, and each can be seen when it has the focus. */
async function everyStop(page: Page): Promise<string[]> {
  const controls = await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo(0, 0);
    const all = document.querySelectorAll<HTMLElement>(
      "button, a[href], input, select, [tabindex]",
    );
    return [...all]
      .filter((element) => element.tabIndex >= 0 && !element.matches(":disabled"))
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .map((element, at) => {
        element.dataset["stop"] = String(at);
        const picture = element.querySelector("img")?.alt;
        return element.getAttribute("aria-label") ?? picture ?? element.textContent;
      });
  });
  const visited: (string | null)[] = [];
  const hidden: string[] = [];
  const look = () =>
    page.evaluate(async () => {
      // A new focus can scroll the log, and the button to its newest line comes or goes a frame later.
      for (let frames = 0; frames < 2; frames += 1)
        await new Promise((done) => requestAnimationFrame(done));
      const element = document.activeElement as HTMLElement;
      const box = element.getBoundingClientRect();
      const top = Math.max(box.top, 0);
      const bottom = Math.min(box.bottom, innerHeight);
      const [x, y] = [box.left + box.width / 2, (top + bottom) / 2];
      const hit = bottom - top < 8 ? null : document.elementFromPoint(x, y);
      const shown = hit !== null && (element.contains(hit) || hit.contains(element));
      return {
        stop: element.dataset["stop"] ?? null,
        shown,
        text: element.textContent,
        html: element.outerHTML.slice(0, 160),
      };
    });
  // The first of them, and the rest by Tab.
  await page.locator("[data-stop='0']").focus();
  for (const at of controls.keys()) {
    if (at > 0) await page.keyboard.press("Tab");
    let stop = await look();
    if (stop.stop === null && stop.text === "Newest ↓") {
      // Tab among the links of the log scrolls it up, and with that this button comes.
      if (!stop.shown) hidden.push(stop.html);
      await page.keyboard.press("Tab");
      stop = await look();
    }
    visited.push(stop.stop);
    if (!stop.shown) hidden.push(stop.html);
  }
  expect(hidden).toEqual([]);
  expect(visited).toEqual(controls.map((_, at) => String(at)));
  return controls;
}

const toFoot = (page: Page) =>
  page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });

/** What a moment asks you. */
function asks({ view: { pending } }: Moment) {
  if (pending === null || !("options" in pending)) throw new Error("no decision of yours");
  return pending;
}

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

    test("the parts lie in the order of the keyboard, and Tab shows every control", async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const { view, events } = twenty(await late());
      const server = await openTable(page, { view, events });
      const tops = await table(page).evaluate((root) =>
        [...root.querySelectorAll("section")].map((part) => part.getBoundingClientRect().top),
      );
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      const stops = await everyStop(page);
      const hand = view.hand.map(({ cardId }) => cardLabel(cardId));
      expect(stops.filter((name) => hand.includes(name)).length).toBeGreaterThanOrEqual(20);
      const others = view.players.slice(1).map(({ name }) => `View ${name}'s Base`);
      const supply = view.supply.map(({ cardId }) => cardLabel(cardId));
      const last = ["Help", "Report a problem", "Suggest a change"];
      expect(stops).toEqual(
        expect.arrayContaining([
          ...supply,
          ...others,
          ...view.influencesInGame,
          "Leave game",
          ...last,
        ]),
      );
      // The buttons at the foot after the game cover no focus either.
      server.update(ended(await six()));
      await page.getByRole("button", { name: "Explore the table" }).press("Enter");
      await expect(page.getByRole("button", { name: "Back to lobby" })).toBeInViewport();
      expect(await everyStop(page)).toEqual(
        expect.arrayContaining(["Show result", "Back to lobby", "View Flo's Base", ...last]),
      );
    });

    for (const by of ["mouse", "keyboard"] as const) {
      test(`a Draft, a Build, a Flip, a Defence and a Steal by the ${by}`, async ({ page }) => {
        test.setTimeout(90_000);
        const [game, crowd] = [await late(), longNames(await six())];
        const server = await openTable(page, game);
        const bar = decision(page);
        const button = (name: string | RegExp) => page.getByRole("button", { name });
        const press = async (control: Locator) => {
          if (by === "mouse") {
            await control.click();
            return;
          }
          // Only keys: Tab, or Shift and Tab for what comes before.
          const focused = () => control.evaluate((element) => element === document.activeElement);
          const back = await control.evaluate((element) => {
            const from = document.activeElement?.compareDocumentPosition(element) ?? 0;
            return (from & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
          });
          for (let tabs = 0; tabs < 300 && !(await focused()); tabs += 1)
            await page.keyboard.press(back ? "Shift+Tab" : "Tab");
          await expect(control).toBeFocused();
          await expect(control).toBeInViewport({ ratio: 0.5 });
          await page.keyboard.press("Enter");
        };
        const sent: [string, string][] = [];
        const next = async (moment: Moment) => {
          server.update(moment);
          await expect(bar).toHaveAttribute("data-kind", moment.view.pending?.kind ?? "");
          // For a moment after a choice a pointer answers nothing.
          await expect(page.locator("[data-arming]")).toHaveCount(0);
          // The foot of the page, where the last choice may have left it.
          await toFoot(page);
        };
        const sends = async (moment: Moment, option: string) => {
          sent.push([asks(moment).id, option]);
          await expect.poll(() => choices(server)).toEqual(sent);
        };

        const draft = twenty(nineInSupply(game, 4));
        await next(draft);
        await press(bar.getByRole("button", { name: "Go to Supply" }));
        await expect(page.locator('[data-card="n0"]')).toBeFocused();
        await expect(page.locator('[data-card="n0"]')).toBeInViewport({ ratio: 0.99 });
        await press(page.locator('[data-card="n7"]'));
        await sends(draft, "n7");

        const build = tenModules(threeOrbs(await building()));
        await next(build);
        await press(bar.getByRole("button", { name: "Go to your hand" }));
        await expect(page.locator('[data-card="b0"]')).toBeFocused();
        await press(page.locator('[data-card="b1"]'));
        await expect(page.locator(":focus")).toHaveAttribute("data-offer-cell", /./);
        await expect(page.locator(":focus")).toBeInViewport({ ratio: 0.99 });
        await expect(button(/^Go to/)).toHaveCount(0);
        await press(button(/^Place /).last());
        await expect(page.locator(":focus")).toBeInViewport({ ratio: 0.5 });
        const label = (await button(/^Confirm: /).getAttribute("aria-label")) ?? "";
        await press(button(/^Confirm: /));
        const placed = asks(build).options.find(
          (option) => option.card === "b1" && label === `Confirm: ${option.label}`,
        );
        await sends(build, placed?.id ?? "no such place");

        const stations = flip(crowd, 2);
        await next(stations);
        const opponents = page.getByRole("region", { name: "Opponents" });
        const of = (name: RegExp) => opponents.getByRole("button", { name });
        await press(bar.getByRole("button", { name: "Go to the players" }));
        await expect(of(/^Bea .*Station/)).toBeFocused();
        await press(of(/^Bea .*Station/));
        await press(of(/^Eve .*Station/));
        await press(bar.getByRole("button", { name: /^Flip/ }));
        // Seats 1 and 4.
        await sends(stations, String(2 ** 1 + 2 ** 4));

        const four = ["inf-runaway-bureaucracy", "inf-terran-embargo"];
        const against = longNames(defence(game, four));
        await next(against);
        await press(button("Discard Terran Embargo to defend"));
        await sends(against, "i3");

        const theft = longNames(steal(game));
        await next(theft);
        // Your own Base has nothing to steal: the way to the answers leads back.
        await press(button("Your Base"));
        await expect(button(/^Steal /)).toHaveCount(0);
        await expect(page.locator(":focus")).toHaveAttribute("data-scale", /./);
        await press(bar.getByRole("button", { name: "Go to the Base" }));
        const first = asks(theft).options[0];
        await expect(button(/^Steal /).first()).toBeFocused();
        await expect(button(/^Steal /).first()).toBeInViewport();
        await press(page.locator(`[data-testid="base-card"][data-card="${first.id}"] button`));
        await sends(theft, first.id);
      });
    }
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

/** Everything in the open dialog can be scrolled into the window, and nothing in it is too wide. */
async function whole(page: Page, name: string) {
  const dialog = page.getByRole("dialog").last();
  await expect(dialog, name).toBeVisible();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  const box = await dialog.boundingBox();
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  if (box === null) throw new Error("no dialog");
  expect(Math.min(box.x, box.y, width - box.x - box.width), name).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, name).toBeLessThanOrEqual(height);
  expect(await tooWide(page), name).toEqual([]);
  const parts = await dialog.evaluate((root) =>
    [root, ...root.querySelectorAll("*")]
      .filter(({ clientWidth, scrollWidth }) => clientWidth > 1 && scrollWidth > clientWidth + 1)
      .map((part) => part.outerHTML.slice(0, 160)),
  );
  expect(parts, name).toEqual([]);
  for (const button of await dialog.locator("button:enabled").all()) {
    await button.focus();
    await expect(button, name).toBeInViewport({ ratio: 0.99 });
    // Nothing lies over it, and it over nothing: a trial takes the same press as a player.
    await button.click({ trial: true });
  }
  // The last line of text, too: what clips it scrolls.
  const text = dialog.locator("p, h2, h3, li").last();
  await text.scrollIntoViewIfNeeded();
  await expect(text, name).toBeInViewport();
}

for (const { width, height } of ZOOMED) {
  test.describe(`over the table at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height } });

    test("each dialog lies in the window, and all of it can be reached", async ({ page }) => {
      test.setTimeout(60_000);
      const game = longNames(await late());
      const server = await openTable(page, game);
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const influences = page.getByRole("region", { name: "Influences in this game" });
      for (const [name, opener] of [
        ["an Influence", influences.getByRole("button").first()],
        ["the Discard", button("View Discard pile")],
        ["Help", button("Help")],
        ["Leave game", button("Leave game")],
      ] as const) {
        await opener.click();
        await whole(page, name);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
      const four = ["inf-runaway-bureaucracy", "inf-terran-embargo"];
      for (const [name, moment] of [
        ["order", longNames(order(game))],
        ["defence", longNames(defence(game, four))],
        ["choose one", longNames(chooseOne(game))],
        ["defer", longNames(defer(game))],
      ] as const) {
        server.update(moment);
        await expect(decision(page)).toHaveAttribute("data-kind", name.replace(" ", "_"));
        await whole(page, name);
      }
      server.update(longNames(ended(await six(), true)), "g2");
      await expect(page.getByRole("dialog", { name: "Game result" })).toBeVisible();
      await whole(page, "the result");
      // Its buttons lie over no player.
      const rows = page.getByRole("list", { name: "Players", exact: true }).getByRole("listitem");
      for (const row of await rows.all()) await row.click({ trial: true });
    });

    test("a choice is set aside and shown again: the bar stays, and its answers come into view", async ({
      page,
    }) => {
      const game = longNames(await late());
      const server = await openTable(page, game);
      const show = page.getByRole("button", { name: "Show choices" });
      const hide = page.getByRole("button", { name: "Hide and look at the table" });
      const answers = page.getByRole("dialog").getByRole("listitem").getByRole("button");
      for (const [kind, moment] of [
        ["order", order(game)],
        ["defence", defence(game, ["inf-runaway-bureaucracy", "inf-terran-embargo"])],
        ["choose_one", chooseOne(game)],
        ["defer", defer(game)],
      ] as const) {
        server.update(longNames(moment));
        await expect(decision(page)).toHaveAttribute("data-kind", kind);
        await hide.click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(decision(page).getByRole("button")).toHaveCount(1);
        expect(await tooWide(page), kind).toEqual([]);
        // At the foot of the page, too, and nothing lies over it.
        await page.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
        });
        await expect.poll(() => page.evaluate(() => scrollY), kind).toBeGreaterThan(0);
        await expect(show, kind).toBeInViewport({ ratio: 0.99 });
        const bar = await decision(page).boundingBox();
        expect(bar?.height, kind).toBeLessThanOrEqual(height / 2);
        await show.click();
        await expect(answers.first(), kind).toBeInViewport({ ratio: 0.99 });
        await expect(page.locator("[data-arming]")).toHaveCount(0);
        await whole(page, kind);
      }
      expect(choices(server)).toEqual([]);
    });

    test("Choose one and now or later show their text and the first answer, which has the focus", async ({
      page,
    }) => {
      const game = await late();
      // The longest text of a Module. In the lowest window it costs the answer its lower edge.
      const long = JSON.parse(
        JSON.stringify(defer(game))
          .replaceAll("mod-experimental-borehole", "mod-artificial-intellect")
          .replaceAll("Experimental Borehole", "Artificial Intellect")
          // A new question has a new id.
          .replaceAll("d911", "d913"),
      ) as typeof game;
      const server = await openTable(page, game);
      const dialog = page.getByRole("dialog");
      for (const [moment, ends, words, seen] of [
        [chooseOne(game), "Flip a Station", "On playing this card", 0.99],
        [defer(game), "Borehole now", "On playing this card", 0.99],
        [long, "Intellect now", "Credits are also gained", 0.8],
      ] as const) {
        server.update(moment);
        const answer = dialog.getByRole("listitem").getByRole("button").first();
        await expect(answer).toContainText(ends);
        const text = dialog.getByText(words);
        await expect(dialog.getByRole("heading")).toBeInViewport({ ratio: 1 });
        await expect(text).toBeInViewport();
        // Its focus has scrolled nothing away.
        await expect(answer).toBeFocused();
        await expect(answer).toBeInViewport({ ratio: seen });
        // The parts of the body lie under one another, and the card beside them.
        const over = await dialog.evaluate((root) => {
          const parts = [...root.querySelectorAll("h2, h2 + div p, h2 + div img, h2 + div button")];
          const boxes = parts.map((part) => part.getBoundingClientRect());
          return parts.flatMap((part, at) =>
            boxes
              .slice(at + 1)
              .filter((box) => {
                const wide =
                  Math.min(box.right, boxes[at].right) - Math.max(box.left, boxes[at].left);
                const high =
                  Math.min(box.bottom, boxes[at].bottom) - Math.max(box.top, boxes[at].top);
                return part.tagName !== "H2" && wide > 1 && high > 1;
              })
              .map(() => part.outerHTML.slice(0, 120)),
          );
        });
        expect(over).toEqual([]);
        await whole(page, ends);
      }
      expect(choices(server)).toEqual([]);
    });

    test("a card opened by a press makes way for the choices, a new one and the result", async ({
      page,
    }) => {
      const game = await late();
      const server = await openTable(page, waitingOn(game, 2));
      const show = page.getByRole("button", { name: "Show choices" });
      const dialog = page.getByRole("dialog");
      // While you wait, too: open to stay, and about to open under the pointer.
      const first = page.getByLabel("Your hand").getByRole("button").first();
      await first.click();
      await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
      server.update(defence(game));
      await expect(dialog).toHaveCount(1);
      await expect(dialog).toHaveAccessibleName(/played Double Agent/);
      await expect(dialog).toBeFocused();
      server.update(waitingOn(game, 2));
      await expect(dialog).toHaveCount(0);
      await page.mouse.move(1, 1);
      await first.hover();
      server.update(order(game));
      await expect(dialog).toHaveAccessibleName("Choose the order");
      await page.waitForTimeout(700);
      await expect(dialog).toHaveCount(1);
      const read = async () => {
        await page.keyboard.press("Escape");
        await expect(show).toBeFocused();
        await page.getByLabel("Your hand").getByRole("button").first().click();
        await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
      };
      await read();
      await page.keyboard.press("Escape");
      await show.click();
      await expect(dialog).toHaveCount(1);
      await read();
      server.update(defence(game));
      await expect(dialog).toHaveCount(1);
      await expect(dialog).toHaveAccessibleName(/played Double Agent/);
      await read();
      server.update(ended(game));
      await expect(dialog).toHaveCount(1);
      await expect(dialog).toHaveAccessibleName("Game result");
      expect(choices(server)).toEqual([]);
    });

    test("a press on a card that answers nothing opens it to read, until Close", async ({
      page,
    }) => {
      const server = await openTable(page, await late());
      const card = page.getByLabel("Your hand").getByRole("button").first();
      await card.click();
      const reader = page.getByRole("dialog");
      await whole(page, "the reader");
      // The pointer may leave the card and scroll the text.
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 2000);
      const left = () =>
        reader.evaluate((view) => view.scrollHeight - view.clientHeight - view.scrollTop);
      await expect.poll(left).toBeLessThanOrEqual(1);
      await reader.getByRole("button", { name: "Close" }).click();
      await expect(reader).toHaveCount(0);
      await expect(card).toBeFocused();
      // Beside it a press closes it too, and answers nothing.
      await card.click();
      await expect(reader).toBeVisible();
      await page.mouse.click(1, 1);
      await expect(reader).toHaveCount(0);
      // After Escape the mouse rests on the card, which is no wish to read it again.
      await card.click();
      await expect(reader).toBeVisible();
      // The browser says that the mouse left the card, and came back, when it next draws.
      await page.waitForTimeout(300);
      await page.keyboard.press("Escape");
      await expect(reader).toHaveCount(0);
      await page.waitForTimeout(800);
      await expect(reader).toHaveCount(0);
      expect(choices(server)).toEqual([]);
    });

    test("the wheel scrolls the view of a card under the pointer when its text is long", async ({
      page,
    }) => {
      await openTable(page, await late());
      const card = page.getByLabel("Your hand").getByRole("button").first();
      await card.hover();
      const view = page.getByRole("dialog");
      await expect(view).toBeVisible();
      const hidden = await view.evaluate((element) => element.scrollHeight - element.clientHeight);
      if (hidden === 0) return;
      await page.mouse.wheel(0, 2000);
      await expect
        .poll(() => view.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(hidden - 1);
      expect(await page.evaluate(() => scrollY)).toBe(0);
    });
  });
}

test.describe("faults a review found", () => {
  test("an Order asked again opens at its top", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 225 });
    const game = await late();
    const three = ["inf-space-cowboy-capitalism", "inf-runaway-bureaucracy", "inf-terran-embargo"];
    const server = await openTable(page, order(game, three));
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Resolve Terran Embargo next" }).click();
    const down = () => dialog.evaluate((element) => element.scrollTop);
    expect(await down()).toBeGreaterThan(100);
    server.update(order(game, three.slice(0, 2)));
    await expect(dialog.getByRole("button", { name: /^Resolve/ })).toHaveCount(2);
    expect(await down()).toBe(0);
  });

  test("the wheel and a press on the text belong to an open reader", async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 410 });
    const { view, events } = waitingOn(await late(), 2);
    const hand = [{ instance: "long", cardId: "inf-terran-embargo" }, ...view.hand];
    await openTable(page, { view: { ...view, hand }, events });
    const reader = page.getByRole("dialog");
    for (const opener of [
      page.locator('[data-card="long"]'),
      page
        .getByRole("region", { name: "Influences in this game" })
        .getByRole("button", { name: "Terran Embargo" }),
    ]) {
      await opener.click();
      await expect(reader).toBeVisible();
      const from = await page.evaluate(() => scrollY);
      await reader.getByRole("heading").click();
      await expect(reader).toBeVisible();
      const long = await reader.evaluate((view) => view.scrollHeight - view.clientHeight);
      expect(long).toBeGreaterThan(0);
      await page.mouse.wheel(0, 2000);
      await expect
        .poll(() => reader.evaluate((view) => view.scrollTop))
        .toBeGreaterThanOrEqual(long - 1);
      expect(await page.evaluate(() => scrollY)).toBe(from);
      await reader.getByRole("button", { name: "Close" }).click();
      await expect(reader).toHaveCount(0);
    }
  });

  test("a zoom during the game keeps what has the focus in view", async ({ page }) => {
    test.setTimeout(60_000);
    const full = { width: 1440, height: 900 };
    const zooms = [
      { width: 720, height: 450 },
      { width: 360, height: 225 },
    ];
    await page.setViewportSize(full);
    const server = await openTable(page, nineInSupply(await late(), 4));
    const focused = page.locator(":focus");
    const kept = async (control: Locator) => {
      for (const size of [...zooms, full, zooms[1], full]) {
        await page.setViewportSize(size);
        await expect(page.locator("[data-column]")).toHaveCount(size === full ? 0 : 1);
        await expect(control).toBeFocused();
        await expect(control).toBeInViewport({ ratio: 0.5 });
        // Not under the decision either.
        const [box, bar] = [await control.boundingBox(), await decision(page).boundingBox()];
        if (box === null || bar === null) throw new Error("not drawn");
        if (size !== full) expect(box.y + box.height / 2).toBeGreaterThan(bar.y + bar.height);
      }
    };
    await page.locator('[data-card="n7"]').focus();
    await kept(page.locator('[data-card="n7"]'));

    server.update(await building());
    await expect(decision(page)).toHaveAttribute("data-kind", "build");
    await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().focus();
    await page.keyboard.press("Enter");
    await expect(focused).toHaveAttribute("data-offer-cell", /./);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /^Confirm/ })).toBeVisible();
    await kept(page.locator("[data-offer-preview]"));
    await expect(page.getByRole("button", { name: /^Confirm/ })).toBeInViewport();
    expect(choices(server)).toEqual([]);
  });

  test("no card of the hand lies over the decision", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 256 });
    const game = await late();
    await openTable(page, game);
    const cards = page.getByLabel("Your hand").getByRole("button");
    for (const raise of ["focus", "hover"] as const) {
      await page.evaluate(() => {
        scrollTo(0, 0);
      });
      if (raise === "focus") await page.keyboard.press("Tab");
      await cards.nth(1)[raise]();
      const covered = await page.evaluate(() => {
        const bar = document.querySelector('section[aria-label="Your decision"]');
        const card = document.querySelectorAll('section[aria-label="Your hand"] button')[1];
        if (bar === null) return ["no decision"];
        scrollBy(0, card.getBoundingClientRect().top + 30);
        const { left, width } = card.getBoundingClientRect();
        const { height } = bar.getBoundingClientRect();
        return [4, height / 2, height - 4]
          .map((y) => document.elementFromPoint(left + width / 2, y))
          .filter((hit) => !bar.contains(hit))
          .map((hit) => hit?.outerHTML.slice(0, 120));
      });
      expect(covered, raise).toEqual([]);
    }
  });

  test("names of twenty wide letters break in the lobby, the waiting room and the counters", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 256 });
    const server = await openLobby(page, []);
    await page.getByRole("textbox", { name: "Name" }).fill("Ann");
    await page.getByRole("button", { name: "Enter the lobby" }).click();
    const wide = "W".repeat(20);
    const game = {
      id: "o1",
      creator: wide,
      seats: 4,
      humansWanted: 3,
      humans: [wide, "Cy"],
      bots: 1,
      options: { influences: true, kickstarter: false, botBrain: "builtin" as const },
    };
    /** The box of the drawn letters of `text`: they can reach out of their element. */
    const letters = (text: string) =>
      page
        .getByText(text)
        .first()
        .evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return range.getBoundingClientRect().right;
        });
    server.lobby([game]);
    const join = page.getByRole("button", { name: "Join" });
    await expect(join).toBeVisible();
    expect(await tooWide(page)).toEqual([]);
    expect(await letters(wide)).toBeLessThanOrEqual((await join.boundingBox())?.x ?? 0);
    await join.click({ trial: true });

    server.lobby([{ ...game, creator: "Ann", humans: ["Ann", wide] }]);
    await expect(page.getByRole("heading", { name: "Waiting for players" })).toBeVisible();
    expect(await tooWide(page)).toEqual([]);
    expect(await letters(wide)).toBeLessThan(320 - 24);

    for (const size of [
      { width: 640, height: 512 },
      { width: 320, height: 256 },
    ]) {
      await page.setViewportSize(size);
      const { view, events } = wideNames(waitingOn(await six(), 2), true);
      const players = view.players.map((player) => ({ ...player, connected: player.seat !== 1 }));
      server.update({ view: { ...view, players }, events });
      await expect(page.locator("[data-column]")).toBeAttached();
      const cut = await page.getByRole("region", { name: "Table" }).evaluate((root) =>
        [...root.querySelectorAll("h3, h4, strong, span, b")]
          .filter(({ textContent }) => /^W{19}/.test(textContent))
          .filter(
            ({ scrollWidth, clientWidth }) => clientWidth > 0 && scrollWidth > clientWidth + 1,
          )
          .map(({ outerHTML }) => outerHTML.slice(0, 160)),
      );
      expect(cut).toEqual([]);
      expect(await tooWide(page)).toEqual([]);
    }
  });

  for (const size of [
    { width: 320, height: 256 },
    { width: 360, height: 225 },
  ])
    test(`the lobby's fields, and Leave on its way, fit ${String(size.width)}x${String(size.height)}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const server = await openLobby(page, []);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).click();
      /** All of it lies in the window, and nothing lies over it. */
      const clear = async (part: Locator) => {
        await part.scrollIntoViewIfNeeded();
        await expect(part).toBeInViewport({ ratio: 0.99 });
        const free = await part.evaluate((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          const at = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
          return at !== null && element.contains(at) && element.scrollWidth <= element.clientWidth;
        });
        expect(free).toBe(true);
      };
      for (const name of ["Players, human or not", "Non-human players"]) {
        const field = page.getByRole("spinbutton", { name, exact: true });
        await clear(field.locator(".."));
        await clear(field);
      }
      expect(await tooWide(page)).toEqual([]);

      server.lobby([
        {
          id: "o1",
          creator: "Ann",
          seats: 4,
          humansWanted: 3,
          humans: ["Ann", "Cy"],
          bots: 1,
          options: { influences: true, kickstarter: false, botBrain: "builtin" as const },
        },
      ]);
      const leave = page.getByRole("button", { name: "Leave", exact: true });
      await leave.click();
      await expect(leave).toBeDisabled();
      await clear(leave);
      expect(await tooWide(page)).toEqual([]);

      server.lobby([]);
      server.update(longNames(waitingOn(await six(), 2)), "g2");
      const leaveGame = page.getByRole("button", { name: "Leave game", exact: true });
      await leaveGame.click();
      await page.getByRole("dialog").getByRole("button", { name: "Leave game" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(leaveGame).toBeDisabled();
      await clear(leaveGame);
      expect(await tooWide(page)).toEqual([]);
    });

  test("a victory of two long names leaves the standings to read", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 410 });
    await openTable(page, wideNames(ended(await six(), true)));
    const dialog = page.getByRole("dialog", { name: "Game result" });
    for (const size of [
      { width: 320, height: 410 },
      { width: 640, height: 410 },
    ]) {
      await page.setViewportSize(size);
      await whole(page, "the shared result");
      const rows = dialog.getByRole("listitem");
      for (const row of await rows.all()) await row.click({ trial: true });
      // What scrolls shows two rows or more at once.
      const [shown, row] = await dialog.evaluate((root) => {
        const list = root.querySelector("ol, ul");
        let least = innerHeight;
        for (let at = list?.parentElement; at && root.contains(at); at = at.parentElement)
          if (getComputedStyle(at).overflowY !== "visible")
            least = Math.min(least, at.clientHeight);
        return [least, list?.children[0].getBoundingClientRect().height ?? 0];
      });
      expect(shown).toBeGreaterThan(Math.min(2 * row, 160));
    }
  });
});
