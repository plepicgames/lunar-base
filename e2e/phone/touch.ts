// Fingers on a phone's screen for the phone table's browser tests, sent through the browser's
// touch input as a phone sends them.

import type { CDPSession, Locator, Page } from "@playwright/test";

export interface Finger {
  readonly x: number;
  readonly y: number;
  readonly id: number;
}

/** Fingers on the screen through the browser's touch input, as a phone sends them. */
export class Touch {
  private readonly cdp: CDPSession;
  private readonly page: Page;

  private constructor(page: Page, cdp: CDPSession) {
    this.page = page;
    this.cdp = cdp;
  }

  static async on(page: Page): Promise<Touch> {
    return new Touch(page, await page.context().newCDPSession(page));
  }

  /**
   * Fingers lift. Chromium takes a tap that comes at once after a fast drag for the end of a
   * fling and sends no click; a person's next tap comes later. A next drag need not wait.
   */
  async lift(then = 600) {
    // The fingers rest a moment first, so they lift with no speed to fling.
    await this.page.waitForTimeout(100);
    await this.send("touchEnd", []);
    await this.page.waitForTimeout(then);
  }

  /** Fingers lift, with no wait after it: for a check or another drag, not for a tap. */
  async letGo() {
    await this.send("touchEnd", []);
  }

  /** A drag on the stage before a check or another drag. The table reads it itself: no fling. */
  async dragStage(from: Finger, to: { x: number; y: number }) {
    await this.drag(from, to, true);
    await this.letGo();
  }

  async send(type: "touchStart" | "touchMove" | "touchEnd", fingers: readonly Finger[]) {
    await this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...fingers] });
  }

  /** One finger from `from` to `to` in steps, lifted unless `hold`. */
  async drag(from: Finger, to: { x: number; y: number }, hold = false) {
    await this.send("touchStart", [from]);
    for (let step = 1; step <= 6; step += 1) {
      const x = from.x + ((to.x - from.x) * step) / 6;
      const y = from.y + ((to.y - from.y) * step) / 6;
      await this.send("touchMove", [{ ...from, x, y }]);
    }
    if (!hold) await this.lift();
  }

  /** Two fingers either side of `centre`, from `from` apart to `to` apart. */
  async pinch(centre: { x: number; y: number }, from: number, to: number) {
    const at = (gap: number): Finger[] => [
      { x: centre.x - gap / 2, y: centre.y, id: 1 },
      { x: centre.x + gap / 2, y: centre.y, id: 2 },
    ];
    await this.send("touchStart", at(from));
    for (let step = 1; step <= 8; step += 1) {
      await this.send("touchMove", at(from + ((to - from) * step) / 8));
    }
    await this.letGo();
  }
}

/**
 * The page's own clock, held still: `Date.now` and every timer of the page move only by `wait`,
 * which takes no real time. A probe at 640 ms of a wait of 700 is then at 640 ms on any machine,
 * and hundreds of them take seconds. Call `hold` before the page loads and `still` after it.
 */
const held = new WeakSet<Page>();
export const clock = {
  hold: (page: Page) => {
    held.add(page);
    return page.clock.install();
  },
  still: (page: Page) => page.clock.pauseAt(Date.now() + 60_000),
  wait: (page: Page, ms: number) => page.clock.runFor(ms),
  /** `ms` pass on the page, whether its clock is held or runs. */
  pass: (page: Page, ms: number) =>
    held.has(page) ? page.clock.runFor(ms) : page.waitForTimeout(ms),
  isHeld: (page: Page) => held.has(page),
};

/** A sheet that opened by itself has risen into its place, so that it can be measured. */
export const risen = (sheet: Locator) =>
  sheet.evaluate((one) => Promise.all(one.getAnimations().map(({ finished }) => finished)));

/** A tap `by` pixels outside the middle of one side of `target`, where a finger just misses it. */
export async function tapOutside(
  page: Page,
  target: Locator,
  side: "left" | "right" | "above" | "below",
  by = 4,
) {
  // A held clock ends the wait of a sheet while it still rises: the tap would land on the button.
  const box = await target.evaluate(async (one) => {
    const rising = one.closest("[data-rises]")?.getAnimations() ?? [];
    await Promise.all(rising.map(({ finished }) => finished));
    const { x, y, width, height } = one.getBoundingClientRect();
    return { x, y, width, height };
  });
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const at = {
    left: [box.x - by, y],
    right: [box.x + box.width + by, y],
    above: [x, box.y - by],
    below: [x, box.y + box.height + by],
  }[side];
  await page.touchscreen.tap(at[0], at[1]);
}

/** The three sizes of a phone held upright. */
export const PORTRAITS = [
  [360, 640],
  [390, 664],
  [390, 844],
] as const;

/**
 * A phone on its side: with the browser's bars hidden, and with them showing, which is also what
 * the notch leaves of it.
 */
export const SIDES = [
  [844, 390],
  [750, 340],
] as const;

export const PHONES = [...PORTRAITS, ...SIDES] as const;

export interface Spot {
  readonly x: number;
  readonly y: number;
}

/**
 * The middle of each of `targets` that is on the screen, asked in one question. With `reached`,
 * only where a tap reaches the target itself: not one scrolled out of its sheet or covered.
 */
export const middles = (targets: Locator, reached = false): Promise<Spot[]> =>
  targets.evaluateAll(async (all, reached) => {
    // A sheet that opened by itself rises for a moment: where its controls come to rest counts.
    const rising = all.flatMap((target) => target.closest("[data-rises]")?.getAnimations() ?? []);
    await Promise.all(rising.map(({ finished }) => finished));
    return all.flatMap((target) => {
      const { x, y, width, height } = target.getBoundingClientRect();
      const spot = { x: x + width / 2, y: y + height / 2 };
      if (reached && !target.contains(document.elementFromPoint(spot.x, spot.y))) return [];
      return spot.y < 0 || spot.y > innerHeight ? [] : [spot];
    });
  }, reached);

export async function stageCentre(page: Page) {
  const box = await page.getByTestId("phone-stage").boundingBox();
  if (box === null) throw new Error("the stage is not drawn");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
