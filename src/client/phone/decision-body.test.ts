import { describe, expect, test } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { player, view } from "../testing/view-fixture.ts";
import { bodyOf, bodyTitle } from "./decision-body.ts";
import type { Asked, Option } from "./decision-model.ts";

const asked = (kind: string, options: Option[]): Asked => ({ id: "d9", seat: 0, kind, options });
const names = (players: number): GameView["players"] =>
  Array.from({ length: players }, (_, seat) =>
    player(seat, { name: ["Ann", "Bea", "Cy", "Dee"][seat] }),
  );

describe("bodyOf", () => {
  test("choose one and defer show the card whose text it is", () => {
    const game = view({ play: [{ instance: "a1", cardId: "agt-solicitor" }] });
    const options = [
      { id: "0", label: "Flip a Station", card: "a1" },
      { id: "1", label: "Steal Module: Asteroid Grinder", card: "a1" },
    ];
    for (const kind of ["choose_one", "defer"]) {
      expect(bodyOf(game, asked(kind, options))).toMatchObject({
        kind: "card",
        cardId: "agt-solicitor",
        choices: [{ option: "0" }, { option: "1" }],
      });
    }
  });

  test("a defence shows the Agent in play, who played it, and Do not defend last", () => {
    const game = view({ play: [{ instance: "a1", cardId: "agt-double-agent" }] });
    const pending = asked("defence", [
      { id: "decline", label: "Do not defend", actor: 1 },
      { id: "h1", label: "Discard Lunar Alliance to defend", card: "h1", actor: 1 },
    ]);
    expect(bodyOf(game, pending)).toMatchObject({
      kind: "card",
      cardId: "agt-double-agent",
      choices: [{ option: "h1" }, { option: "decline" }],
    });
    expect(bodyTitle(game, pending)).toBe("Bea played Double Agent");
    const own = asked("defence", [{ id: "decline", label: "Do not defend", actor: 0 }]);
    expect(bodyTitle(game, own)).toBe("You played Double Agent");
  });

  test("an order shows each card", () => {
    const game = view({
      hand: [
        { instance: "h1", cardId: "mod-depot" },
        { instance: "h2", cardId: "mod-oort-dome" },
      ],
    });
    const pending = asked("order", [
      { id: "0", label: "Resolve Depot next", card: "h1" },
      { id: "1", label: "Resolve Oort Dome next", card: "h2" },
    ]);
    expect(bodyOf(game, pending)).toMatchObject({
      kind: "cards",
      items: [{ cardId: "mod-depot" }, { cardId: "mod-oort-dome" }],
    });
  });

  test("a target and an exchange show the players named, with the option of each", () => {
    const game = view({ players: names(3) });
    const options = [2, 1].map((seat) => ({
      id: String(seat),
      label: `Steal from Player ${String(seat + 1)}`,
      target: seat,
    }));
    const body = bodyOf(game, asked("target", options));
    if (body.kind !== "players") throw new Error(body.kind);
    expect(body.items.map(({ player: { name }, choice }) => [name, choice.label])).toEqual([
      ["Cy", "Steal from Cy"],
      ["Bea", "Steal from Bea"],
    ]);
    expect(body.stations).toBe(false);
    expect(bodyOf(game, asked("exchange_station", options))).toMatchObject({ stations: true });
  });

  test("an order and a defence that lack their card keep every option and what else is known", () => {
    const found = { id: "0", label: "Resolve Depot next", card: "m-depot", actor: 1 };
    const lost = { ...found, id: "1", card: "zz" };
    const resolver = "Bea resolves this effect.";
    expect(bodyOf(view(), asked("order", [found, lost]))).toMatchObject({
      kind: "cards",
      items: [
        { cardId: "mod-depot", resolver, choice: { option: "0" } },
        { cardId: null, text: null, resolver, choice: { option: "1" } },
      ],
    });
    expect(bodyOf(view(), asked("defence", [{ ...lost, id: "decline" }]))).toMatchObject({
      kind: "card",
      cardId: null,
      choices: [{ option: "decline" }],
    });
  });

  test("a body that lacks its card, player or seats is the plain list, as a new kind is", () => {
    const game = view();
    const bare = [{ id: "0", label: "Something" }];
    for (const kind of [
      "choose_one",
      "defer",
      "target",
      "exchange_station",
      "flip",
      "a_new_kind",
    ]) {
      expect(bodyOf(game, asked(kind, bare)), kind).toEqual({ kind: "list" });
    }
    const lost = [{ id: "0", label: "From nobody", target: 5, seats: [5], card: "zz" }];
    for (const kind of ["choose_one", "target", "flip"]) {
      expect(bodyOf(game, asked(kind, lost)), kind).toEqual({ kind: "list" });
    }
  });
});
