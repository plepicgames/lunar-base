// A player at the phone table on the real server, by taps alone. It reads what the server sends,
// lets the built-in player choose from the same view a person has, and answers on the screen: a
// card is read and its button pressed, a Module goes on a place of the stage, a Flip is set by its
// switches. It makes no choice from the cards of one game, so it plays whatever is dealt.

import type { Locator, Page } from "@playwright/test";
import { builtinMaker } from "../../src/bots/builtin/index.ts";
import type { DecisionRequest } from "../../src/bots/maker.ts";
import { bodyOf } from "../../src/client/phone/decision-body.ts";
import {
  choiceOf,
  decisionModel,
  type Asked,
  type Option,
} from "../../src/client/phone/decision-model.ts";
import { yourDecision } from "../../src/client/table/card-options.ts";
import { buildSelection } from "../../src/client/table/build/selection.ts";
import type { ErrorMessage, GameView, ServerMessage } from "../../src/protocol/messages.ts";
import { expect } from "../fixtures.ts";
import { clock, middles } from "./touch.ts";

type Update = Extract<ServerMessage, { type: "game.update" }>;

export interface Decided {
  readonly decision: string;
  readonly option: string;
}

/** What went over the page's socket and wrong on the page. */
export interface Wire {
  /** The latest view, or null before the first. */
  readonly view: () => GameView | null;
  readonly events: Update["events"];
  readonly decided: Decided[];
  readonly refused: ErrorMessage[];
  readonly pageErrors: string[];
  /** Resolves once `done` holds, asked again after each message. */
  readonly until: (done: () => boolean, what: string) => Promise<void>;
}

/** Listens to `page`. Call it before the page opens. */
export function listen(page: Page): Wire {
  let view: GameView | null = null;
  const events: Update["events"][number][] = [];
  const decided: Decided[] = [];
  const refused: ErrorMessage[] = [];
  const pageErrors: string[] = [];
  const waiting = new Set<() => void>();
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      const { type, decision, option } = JSON.parse(String(payload)) as Decided & { type: string };
      if (type === "game.decide") decided.push({ decision, option });
    });
    socket.on("framereceived", ({ payload }) => {
      const message = JSON.parse(String(payload)) as ServerMessage;
      if (message.type === "error") refused.push(message);
      if (message.type === "game.update") {
        view = message.view;
        events.push(...message.events);
      }
      for (const again of [...waiting]) again();
    });
  });
  return {
    view: () => view,
    events,
    decided,
    refused,
    pageErrors,
    until: (done, what) =>
      new Promise((resolve, reject) => {
        const stop = () => {
          clearTimeout(timer);
          waiting.delete(ask);
        };
        const ask = () => {
          if (!done()) return;
          stop();
          resolve();
        };
        const timer = setTimeout(() => {
          stop();
          reject(new Error(`the server never sent ${what}`));
        }, 10_000);
        waiting.add(ask);
        ask();
      }),
  };
}

const dialog = (page: Page) => page.getByRole("dialog").last();
const stage = (page: Page) => page.getByTestId("phone-stage");
const prompt = (page: Page) => page.getByRole("region", { name: "Your decision" });

/** Whether the time of the page is held still, so that its waits take no real time. */
type Held = () => boolean;

/** Lets the wait of `button` pass, as a person who reads it first does, and taps it once. */
async function press(button: Locator, held: Held) {
  const page = button.page();
  await expect(async () => {
    // What the server sent may be drawn after the clock moved: then it waits anew.
    if (held()) await clock.wait(page, 700);
    await expect(button).toHaveAttribute("data-armed", "", { timeout: held() ? 250 : 1_500 });
  }).toPass({ timeout: 8_000 });
  await button.tap();
}

/** Opens what `opener` opens, unless it opened by itself. */
async function open(page: Page, opener: Locator, title?: RegExp) {
  const sheet = page.getByRole("dialog").filter({ hasText: title ?? /./ });
  await expect(async () => {
    if ((await sheet.count()) === 0) await opener.tap({ timeout: 500 });
    await expect(sheet).toHaveCount(1, { timeout: 500 });
  }).toPass({ timeout: 8_000 });
}

/** One player at the phone table. */
export class Player {
  private readonly page: Page;
  private readonly wire: Wire;
  private readonly held: Held;
  /** The hands looked at that have been closed again. */
  private looks = 0;
  private readonly maker = builtinMaker("a player at a phone", 0);

  constructor(page: Page, wire: Wire, held: Held) {
    this.page = page;
    this.wire = wire;
    this.held = held;
  }

  /** The option the built-in player takes: a sensible one, so the game goes somewhere. */
  choose(view: GameView, asked: Asked): Promise<string> {
    const request = { view, decision: asked, seat: asked.seat, events: [...this.wire.events] };
    return this.maker.decide(request as unknown as DecisionRequest, new AbortController().signal);
  }

  /** Closes a hand you looked at: it opened by itself, and takes no touch for 700 ms. */
  async closeLooks(you: number) {
    const all = this.wire.events.filter(
      (event) => event.type === "hand_seen" && "cards" in event && event.looker === you,
    ).length;
    if (all === this.looks) return;
    this.looks = all;
    const sheet = this.page.getByRole("dialog").filter({ hasText: /’s hand · \d/ });
    await expect(sheet).toHaveCount(1);
    await expect(async () => {
      if (this.held()) await clock.wait(this.page, 700);
      if ((await sheet.count()) > 0) {
        await sheet.getByRole("button", { name: "Close" }).tap({ timeout: 1_000 });
      }
      await expect(sheet).toHaveCount(0, { timeout: 250 });
    }).toPass({ timeout: 8_000 });
  }

  /** Answers `asked` with the option `id`, by taps, where a player finds it. */
  async answer(view: GameView, asked: Asked, id: string) {
    const option = asked.options.find((one) => one.id === id);
    if (option === undefined) throw new Error(`${asked.kind} has no option ${id}`);
    if (typeof option.card === "string" && asked.kind === "build") {
      await this.build(view, asked, option);
      return;
    }
    const model = decisionModel(view);
    const holds = [...model.cards].find(([, choices]) => choices.some((one) => one.option === id));
    if (model.loose.some((choice) => choice.option === id)) {
      await press(this.sender(prompt(this.page), view, asked, option), this.held);
    } else if (holds !== undefined && !model.autoOpen) {
      await this.read(view, holds[0]);
      await press(this.sender(dialog(this.page), view, asked, option), this.held);
    } else {
      await this.fromSheet(view, asked, option);
    }
  }

  /** The button that sends `option` in `scope`. Two options may have one label. */
  private sender(scope: Locator, view: GameView, asked: Asked, option: Option): Locator {
    const { label } = choiceOf(view, asked, option);
    const alike = asked.options.filter((one) => choiceOf(view, asked, one).label === label);
    const exact = new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
    const buttons = scope.locator("[data-commit]").filter({ hasText: exact });
    return alike.length > 1 && asked.options.length === alike.length
      ? buttons.nth(alike.indexOf(option))
      : buttons.first();
  }

  /** Opens the reader on the card `instance`, wherever it lies. */
  private async read(view: GameView, instance: string) {
    const card = `[data-instance="${instance}"]`;
    if (view.hand.some((one) => one.instance === instance)) {
      await this.page.getByRole("list", { name: "Your hand" }).locator(card).tap();
      return;
    }
    if (view.supply.some((one) => one.instance === instance)) {
      await open(this.page, prompt(this.page).getByRole("button", { name: "Open Supply" }));
      await dialog(this.page).locator(card).tap();
      return;
    }
    const owner = view.players.find(({ base }) =>
      [base.station, ...base.modules].some((one) => one.instance === instance),
    );
    if (owner === undefined) throw new Error(`${instance} lies nowhere`);
    await this.show(owner.seat);
    await stage(this.page).locator(card).tap();
  }

  /** Brings the Base of `seat` on the stage. */
  private async show(seat: number) {
    const tab = this.page.locator(`#phone-tab-${String(seat)}`);
    if ((await tab.getAttribute("aria-selected")) !== "true") await tab.tap();
    await expect(tab).toHaveAttribute("aria-selected", "true");
  }

  /** The decision's own sheet, which may have opened by itself: a Flip by switches, or a button. */
  private async fromSheet(view: GameView, asked: Asked, option: Option) {
    await open(this.page, prompt(this.page).getByRole("button", { name: /^(Choose|List)…$/ }));
    const body = bodyOf(view, asked);
    if (body.kind !== "stations") {
      await press(this.sender(dialog(this.page), view, asked, option), this.held);
      return;
    }
    const { seats } = option as { seats?: readonly number[] };
    if (this.held()) await clock.wait(this.page, 700);
    for (const seat of seats ?? []) {
      const { name } = view.players[seat];
      const at = dialog(this.page).getByRole("switch", {
        name: new RegExp(`^Flip ${name}( \\(you\\))?:`),
      });
      await expect(async () => {
        // A sheet that opened by itself takes no touch for 700 ms.
        if (this.held()) await clock.wait(this.page, 700);
        await at.tap({ timeout: 1_000 });
        await expect(at).toHaveAttribute("aria-checked", "true", { timeout: 250 });
      }).toPass({ timeout: 8_000 });
    }
    await press(dialog(this.page).getByRole("button", { name: /^Confirm: flip/ }), this.held);
  }

  /** Module, place, Turn, Confirm; from the list when the place is not on the stage. */
  private async build(view: GameView, asked: Asked, option: Option) {
    const card = String(option.card);
    await this.read(view, card);
    await dialog(this.page).getByRole("button", { name: "Build this Module" }).tap();
    const bar = this.page.getByRole("region", { name: "Build" });
    await expect(bar).toBeVisible();
    const [x, y] = [Number(option.x), Number(option.y)];
    const place = stage(this.page).locator(`[data-offer-cell="${String(x)},${String(y)}"]`);
    if ((await middles(place, true)).length === 0) {
      await bar.getByRole("button", { name: "List…" }).tap();
      await press(this.sender(dialog(this.page), view, asked, option), this.held);
      return;
    }
    await place.tap();
    let picked = buildSelection(asked.options, { type: "module", card });
    picked = buildSelection(asked.options, { type: "cell", x, y }, picked);
    const count = String(picked.turns.length);
    for (let turn = 1; ; turn += 1) {
      await expect(bar).toContainText(`turn ${String(turn)} of ${count}`);
      if (picked.option?.id === option.id) break;
      await bar.getByRole("button", { name: "Turn" }).tap();
      picked = buildSelection(asked.options, { type: "turn" }, picked);
    }
    await press(bar.getByRole("button", { name: "Confirm Build" }), this.held);
  }
}

/** Your decision in `view`, unless it is one of `answered`. */
export function askedOf(view: GameView | null, answered: ReadonlySet<string>): Asked | null {
  const asked = view === null || view.result !== null ? null : yourDecision(view);
  return asked === null || answered.has(asked.id) ? null : asked;
}
