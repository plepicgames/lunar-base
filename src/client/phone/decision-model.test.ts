import { describe, expect, test } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { buildPending, player, view } from "../testing/view-fixture.ts";
import { decisionModel, optionGroups, sheetTitle } from "./decision-model.ts";

const asked = (
  kind: string,
  options: { id: string; label: string; card?: string; target?: number }[],
  seat = 0,
) => ({ id: "d9", seat, kind, options }) as NonNullable<GameView["pending"]>;

const hand = [
  { instance: "h1", cardId: "agt-investor" },
  { instance: "h2", cardId: "mod-oort-dome" },
];
const supply = [
  { instance: "s1", cardId: "mod-depot" },
  { instance: "s2", cardId: "agt-investor" },
];

describe("decisionModel", () => {
  test("another player's decision: their name and what they do, no buttons", () => {
    const model = decisionModel(view({ pending: { seat: 1, kind: "draft" } }));
    expect(model).toMatchObject({ asked: null, line: "Bea is drafting a card", hint: null });
    expect(model.loose).toEqual([]);
    expect(model.cards.size).toBe(0);
    expect(model.opens).toBeNull();
  });

  test("a decision for another seat with options is still not yours", () => {
    const model = decisionModel(view({ pending: asked("discard", [{ id: "x", label: "X" }], 1) }));
    expect(model.asked).toBeNull();
  });

  test("an Agent: the Agents glow in the hand, Go on is a button in the prompt", () => {
    const model = decisionModel(
      view({
        hand,
        pending: asked("agent", [
          { id: "h1", label: "Play Investor, pay 1", card: "h1" },
          { id: "go_on", label: "Go on to the Main Action" },
        ]),
      }),
    );
    expect(model.where).toBe("hand");
    expect(model.cards.get("h1")).toEqual([
      { decision: "d9", option: "h1", label: "Play Investor, pay 1" },
    ]);
    expect(model.loose.map(({ option }) => option)).toEqual(["go_on"]);
    expect(model.opens).toBeNull();
  });

  test("a Draft: the cards glow in Supply and the prompt's button opens it", () => {
    const model = decisionModel(
      view({
        supply,
        pending: asked("draft", [
          { id: "s1", label: "Draft Depot", card: "s1" },
          { id: "s2", label: "Draft Investor, pay 1", card: "s2" },
        ]),
      }),
    );
    expect([...model.cards.keys()]).toEqual(["s1", "s2"]);
    expect(model).toMatchObject({ where: "supply", opens: "supply", line: "Draft a card" });
  });

  test("a card the table cannot show sends the player to the sheet of every option", () => {
    const model = decisionModel(
      view({ hand, pending: asked("discard", [{ id: "zz", label: "Discard Lost", card: "zz" }]) }),
    );
    expect(model.opens).toBe("decision");
  });

  test("a main action: the cards with a box glow on your Base, Choose... lists every box", () => {
    const model = decisionModel(
      view({
        pending: asked("main_action", [
          { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0" },
          { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0" },
          { id: "m-depot:0", label: "Depot: Build", card: "m-depot" },
        ]),
      }),
    );
    expect(model.where).toBe("base");
    expect(model.cards.get("station-0")).toHaveLength(2);
    expect(model.opens).toBe("decision");
    expect(model.autoOpen).toBe(false);
  });

  test("a Build keeps Do not Build in the prompt beside the sheet", () => {
    const model = decisionModel(view({ pending: buildPending }));
    expect(model.loose.map(({ label }) => label)).toEqual(["Do not Build"]);
    expect(model.opens).toBe("decision");
    expect(model.hint).toBe("Tap a glowing Module");
  });

  test.each([
    "choose_one",
    "defer",
    "defence",
    "order",
    "target",
    "flip",
    "a_new_kind",
    "constructor",
  ])("%s is answered in the decision's sheet, which may open by itself", (kind) => {
    const model = decisionModel(
      view({
        pending: asked(kind, [
          { id: "0", label: "First", card: "m-depot" },
          { id: "1", label: "Second" },
        ]),
      }),
    );
    expect(model.opens).toBe("decision");
    expect(model.autoOpen).toBe(true);
    expect(model.cards.size).toBe(0);
    expect(model.loose).toEqual([]);
  });

  test("a kind named like something every object inherits is a kind it does not know", () => {
    const model = decisionModel(
      view({ pending: asked("toString", [{ id: "0", label: "First" }]) }),
    );
    expect(model).toMatchObject({ line: "Your decision", hint: "Choose one of the options" });
    expect(sheetTitle("toString")).toBe("Your decision");
  });

  const rover = { instance: "m-rover", cardId: "mod-rover-1", x: 1, y: 0, q: 0 as const };
  const withRover = [
    view().players[0],
    player(1, { base: { ...player(1).base, modules: [rover] } }),
  ];

  test("Steal a Module: the Modules glow on their Base, and the sheet stays closed", () => {
    const model = decisionModel(
      view({
        players: withRover,
        pending: asked("steal_module", [
          { id: "m-rover", label: "Steal Rover at 1,0 from Player 2", card: "m-rover" },
        ]),
      }),
    );
    expect(model.cards.get("m-rover")).toEqual([
      { decision: "d9", option: "m-rover", label: "Steal Rover from Bea" },
    ]);
    expect(model).toMatchObject({ where: "base", seats: [1], opens: "decision", autoOpen: false });
  });

  test("two Modules of one name on one Base keep their places in the labels", () => {
    const rovers = [
      { id: "r1", label: "Steal Rover at 1,0 from Player 2", card: "r1" },
      { id: "r2", label: "Steal Rover at -1,2 from Player 2", card: "r2" },
      { id: "d1", label: "Steal Depot at 0,-1 from Player 2", card: "d1" },
      { id: "r3", label: "Steal Rover at 1,0 from Player 1", card: "r3" },
    ];
    const game = view({ pending: asked("steal_module", rovers) });
    const asks = decisionModel(game).asked;
    if (asks === null) throw new Error("nothing asked");
    expect(optionGroups(game, asks)[0].choices.map(({ label }) => label)).toEqual([
      "Steal Rover at 1,0 from Bea",
      "Steal Rover at -1,2 from Bea",
      "Steal Depot from Bea",
      "Steal Rover from Ann",
    ]);
  });

  test("a Module to steal that no Base shows is chosen in the sheet", () => {
    const model = decisionModel(
      view({ pending: asked("steal_module", [{ id: "zz", label: "Steal Lost", card: "zz" }]) }),
    );
    expect(model).toMatchObject({ seats: [], opens: "decision", autoOpen: true });
  });

  test("a Module to steal that is not on the Base its option names is chosen in the sheet", () => {
    const options = [{ id: "m-rover", label: "Steal Rover", card: "m-rover", target: 0 }];
    const model = decisionModel(
      view({ players: withRover, pending: asked("steal_module", options) }),
    );
    expect(model).toMatchObject({ seats: [], opens: "decision", autoOpen: true });
    expect(model.cards.size).toBe(0);
    expect(model.hint).toBe("Choose from the list");
  });

  test("Exchange Stations: the sheet opens, and each player's Station answers on their Base", () => {
    const options = [{ id: "1", label: "Exchange with Player 2's Station", target: 1 }];
    const model = decisionModel(view({ pending: asked("exchange_station", options) }));
    expect(model.cards.get("station-1")?.map(({ option }) => option)).toEqual(["1"]);
    expect(model).toMatchObject({ where: "base", seats: [], opens: "decision", autoOpen: true });
  });

  test("the end of the game and a table at rest have their own lines", () => {
    expect(decisionModel(view()).line).toBe("Waiting for the next decision");
    const over = view({ result: { reason: "victory", winners: [0], scores: [20, 3] } });
    expect(decisionModel(over).line).toBe("The game is over");
  });
});

describe("optionGroups", () => {
  test("a main action groups the boxes by card, named", () => {
    const pending = asked("main_action", [
      { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0" },
      { id: "m-depot:0", label: "Depot: Build", card: "m-depot" },
      { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0" },
    ]);
    const game = view({ pending });
    const groups = optionGroups(game, decisionModel(game).asked ?? (pending as never));
    expect(groups.map(({ title, choices }) => [title, choices.length])).toEqual([
      ["Terran Outpost", 2],
      ["Depot", 1],
    ]);
  });

  test("a main action of a card that is on no Base names no card", () => {
    const pending = asked("main_action", [
      { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0" },
      { id: "s1:0", label: "Depot: Build", card: "s1" },
    ]);
    const game = view({ supply, pending });
    const groups = optionGroups(game, decisionModel(game).asked ?? (pending as never));
    expect(groups.map(({ title }) => title)).toEqual(["Terran Outpost", null]);
  });

  test("a Build groups its places by Module, Do not Build first and untitled", () => {
    const pending = asked("build", [
      { id: "skip", label: "Do not Build" },
      { id: "h2:0,1,0", label: "Build Oort Dome at 0,1 upright, pay 1", card: "h2" },
      { id: "h3:1,0,0", label: "Build Depot at 1,0 upright, pay 0", card: "h3" },
      { id: "h2:2,0,1", label: "Build Oort Dome at 2,0 turned right, pay 1", card: "h2" },
    ]);
    const game = view({ hand: [...hand, { instance: "h3", cardId: "mod-depot" }], pending });
    const groups = optionGroups(game, decisionModel(game).asked ?? (pending as never));
    expect(
      groups.map(({ title, choices }) => [title, choices.map(({ option }) => option)]),
    ).toEqual([
      [null, ["skip"]],
      ["Oort Dome", ["h2:0,1,0", "h2:2,0,1"]],
      ["Depot", ["h3:1,0,0"]],
    ]);
  });

  test("any other kind is one list in the engine's order", () => {
    const pending = asked("target", [
      { id: "1", label: "Player 2" },
      { id: "0", label: "Player 1" },
    ]);
    const game = view({ pending });
    const [only] = optionGroups(game, decisionModel(game).asked ?? (pending as never));
    expect(only.choices.map(({ option }) => option)).toEqual(["1", "0"]);
    expect(sheetTitle("target")).toBe("Choose a player");
  });
});
