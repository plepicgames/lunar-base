// The built-in player in a game with house rules (rules, section 15).
import { expect, it, test } from "vitest";
import { applyChoice, startGame, viewFor, type DecisionOption } from "../../engine/index.ts";
import type { PlayerView, ViewPlayer } from "../../engine/index.ts";
import { TURN_CAP } from "../../engine/testing/play.ts";
import { playRound } from "../../engine/testing/extra-round.ts";
import type { DecisionRequest } from "../maker.ts";
import { buildPrompt } from "../jev/prompt.ts";
import { builtinMaker, score } from "./index.ts";

const plain = { seats: 2, influences: true, kickstarter: false, startingSeat: 0 };
const WIN = 1_000_000;
const four = ["inf-quarantine", "inf-lunar-alliance", "inf-terran-embargo", "inf-entropic-cascade"];

function request(
  rules: Partial<PlayerView["config"]>,
  kind: string,
  player: Partial<ViewPlayer>,
  hand: readonly string[] = [],
  supply: readonly string[] = [],
): DecisionRequest {
  const view = viewFor(startGame({ ...plain, ...rules }, "house-maker").state, 0);
  const cards = (ids: readonly string[]) => ids.map((cardId) => ({ instance: cardId, cardId }));
  return {
    view: {
      ...view,
      players: view.players.map((p) => (p.seat === 0 ? { ...p, ...player } : p)),
      hand: cards(hand),
      supply: cards(supply),
    },
    decision: { id: "test", seat: 0, kind, options: [] },
    seat: 0,
    events: [],
  };
}
const card = (id: string, price = 0): DecisionOption => ({ id, label: id, card: id, price });
const build = (id: string, price = 0) => ({ ...card(id, price), x: 2, y: 0, q: 0, orbs: [] });
const egregore = "mod-indigo-egregore"; // 3 colonists

test("with two needed, a Build that meets one is worth more than its parts but is no win", () => {
  const value = (rules: object, credits: number) =>
    score(request(rules, "build", { colonists: 7, credits }, [egregore]), build(egregore, 0));
  expect(value({}, 5)).toBe(WIN);
  expect(value({ twoGoals: true }, 5)).toBeLessThan(1_000);
  expect(value({ twoGoals: true }, 5)).toBeGreaterThan(60);
  expect(value({ twoGoals: true }, 20)).toBe(WIN);
});

test("counts the Credits spent: 20 Credits less 2 leave one goal of two", () => {
  const input = request({ twoGoals: true }, "build", { colonists: 7, credits: 20 }, [egregore]);
  expect(score(input, build(egregore, 2))).toBeLessThan(1_000);
  const rich = request({ twoGoals: true }, "build", { colonists: 7, credits: 22 }, [egregore]);
  expect(score(rich, build(egregore, 2))).toBe(WIN);
});

test("goes for a second goal, not for more of a met one", () => {
  const input = request({ twoGoals: true }, "build", { colonists: 11, credits: 3 }, [
    egregore,
    "mod-rover-1",
  ]);
  expect(score(input, build("mod-rover-1"))).toBeGreaterThan(score(input, build(egregore)));
  expect(score(input, build(egregore))).toBeGreaterThanOrEqual(0);
});

test("the bigger base moves the winning Build", () => {
  const at = (colonists: number) =>
    score(request({ biggerBase: true }, "build", { colonists }, [egregore]), build(egregore));
  expect(at(7)).toBeLessThan(1_000);
  expect(at(9)).toBe(WIN);
});

test("collects a fourth Influence only for a win it can be", () => {
  const value = (rules: object, credits = 3) =>
    score(request(rules, "draft", { credits }, four.slice(0, 3), four), card(four[3]));
  expect(value({})).toBeGreaterThan(200);
  expect(value({ twoGoals: true })).toBeLessThan(value({}));
  expect(value({ twoGoals: true }, 20)).toBe(value({}, 3));
  expect(value({ noInfluenceVictory: true })).toBeLessThan(20);
});

test("gives an Influence up before a Module when four of them do not win", () => {
  const value = (rules: object, id: string) =>
    score(request(rules, "discard", {}, [...four, egregore]), card(id));
  expect(value({}, four[0])).toBeLessThan(-WIN / 2);
  expect(value({ noInfluenceVictory: true }, four[0])).toBeGreaterThan(
    value({ noInfluenceVictory: true }, egregore),
  );
  expect(value({ twoGoals: true }, four[0])).toBeGreaterThan(-1_000);
});

test("defends when a theft gives the thief a second goal, not a first", () => {
  const value = (credits: number, colonists: number) => {
    const input = request({ twoGoals: true }, "defence", { credits: 2 }, [four[0]]);
    const players = input.view.players.map((p) =>
      p.seat === 1 ? { ...p, credits, colonists } : p,
    );
    const option = { ...card(four[0]), actor: 1, action: { op: "steal_credits", n: 2 } };
    return score({ ...input, view: { ...input.view, players } }, option);
  };
  expect(value(18, 10)).toBeGreaterThan(WIN);
  expect(value(18, 0)).toBeLessThan(0);
});

const winning = (value: number) => value > WIN / 2;

test("4 held Influences make no Build a win: they may be gone at the end of the turn", () => {
  const icons = ["atom", "rover", "satellite", "dome"];
  const input = request({ twoGoals: true }, "build", { colonists: 8, achievements: icons }, [
    ...four,
    "mod-laika-memorial",
    "mod-hayashi-dome",
    egregore,
  ]);
  // Laika Memorial brings the fifth achievement and Discards the hand.
  const laika = score(input, build("mod-laika-memorial"));
  expect(winning(laika)).toBe(false);
  // Tenth colonist only: one public goal, and the four stay for the end of the turn.
  const first = score(input, build(egregore));
  expect(winning(first)).toBe(false);
  expect(first).toBeGreaterThan(laika);
  // Both public goals at once are the certain win.
  const both = request({ twoGoals: true }, "build", { colonists: 9, credits: 25 }, [
    ...four,
    egregore,
    "mod-laika-memorial",
  ]);
  expect(winning(score(both, build(egregore)))).toBe(true);
});

test("a Flip is judged with the Credits that are left after the Agent is paid", () => {
  const station = {
    instance: "own",
    cardId: "stn-terran-outpost",
    side: "terran_outpost" as const,
    named: "stn-shackleton",
    revealed: true,
  };
  const value = (credits: number, colonists: number) => {
    const input = request({ twoGoals: true }, "agent", { credits, colonists }, [
      "agt-rebel-captain",
    ]);
    const players = input.view.players.map((p) =>
      p.seat === 0 ? { ...p, base: { ...p.base, station, modules: [] } } : p,
    );
    return score({ ...input, view: { ...input.view, players } }, card("agt-rebel-captain", 3));
  };
  expect(winning(value(20, 8))).toBe(false);
  expect(winning(value(23, 8))).toBe(true);
});

test("a Steal that Lunar Alliance forbids is worth nothing, so the Draft that ends it wins", () => {
  const supply = ["inf-lunar-alliance", "inf-space-cowboy-capitalism"];
  const value = (id: string, rules: object, cards = supply) => {
    const input = request(rules, "choose_one", { credits: 18, colonists: 10 }, [], cards);
    const players = input.view.players.map((p) => (p.seat === 1 ? { ...p, credits: 3 } : p));
    const option = { id, label: id, card: "agt-panaman-broker" };
    const play = [{ instance: "agt-panaman-broker", cardId: "agt-panaman-broker" }];
    return score({ ...input, view: { ...input.view, players, play } }, option);
  };
  expect(winning(value("0", { twoGoals: true }))).toBe(true);
  expect(value("1", { twoGoals: true })).toBe(0);
  expect(winning(value("1", { twoGoals: true }, []))).toBe(true);
  // Without house rules it was worth 3 Credits too.
  expect(value("1", {})).toBe(0);
});

test("a fourth Influence is no win when its price takes the Credit goal", () => {
  const price = 3;
  const held = four.slice(0, 3);
  const market = "ks-inf-free-market";
  const value = (credits: number) =>
    score(request({ twoGoals: true }, "draft", { credits }, held, [market]), card(market, price));
  expect(value(23)).toBeGreaterThan(200);
  expect(value(20)).toBeLessThan(100);
  // So the three are not saved for it from a theft that is worth a defence.
  const defends = (credits: number) => {
    const input = request({ twoGoals: true }, "defence", { credits }, held, [market]);
    const action = { op: "steal_module", kind: "dome" };
    return score(input, { ...card(held[0]), actor: 1, action }) > 0;
  };
  expect(defends(20)).toBe(true);
  expect(defends(23)).toBe(false);
});

test("the Jev prompt states the goal of this game", () => {
  const rules = (config: object) => {
    const input = request(config, "agent", {});
    const prompt = buildPrompt({
      ...input,
      decision: { ...input.decision, options: [{ id: "go_on", label: "Go on" }] },
    });
    if (prompt === "too many") throw new Error("Expected a prompt");
    return prompt.state.rules;
  };
  expect(rules({})).toContain("Win by reaching a victory target");
  expect(rules({})).toContain("holding 4 Influences wins only");
  const all = rules({ twoGoals: true, biggerBase: true, noInfluenceVictory: true });
  expect(all).toContain("Win by meeting two victory goals at the same moment");
  expect(all).toContain("The player who meets the most goals at that moment wins");
  expect(rules({})).not.toContain("the most goals");
  expect(all).toContain("holding 4 Influences is no victory goal");
  expect(all).toContain("do not raise the targets");
  expect(all).not.toMatch(/4 Influences wins|raises the/);
  expect(rules({ twoGoals: true })).toContain("holding 4 Influences is one more goal");
});

test("in a round of one more turn each no goal is a win, and each one counts", () => {
  const round = { turnsLeft: 2, previousWinners: [1] };
  const inRound = (input: DecisionRequest) => ({
    ...input,
    view: { ...input.view, extraRound: round },
  });
  const built = (colonists: number, credits: number) =>
    score(
      inRound(request({}, "build", { colonists, credits }, [egregore])),
      build(egregore, credits > 20 ? 2 : 0),
    );
  // The goal is met, but it is no win; it is worth more than the same Build short of it.
  expect(built(7, 3)).toBeLessThan(1_000);
  expect(built(7, 3)).toBeGreaterThan(built(4, 3) + 40);
  // A Build that gives up the Credits goal for colonists wins nothing.
  expect(built(7, 21)).toBeLessThan(built(7, 23) - 40);
  // Four Influences count at the end, also for a player who is not on turn.
  const asked = inRound(request({}, "discard", {}, [...four, egregore]));
  const turn = { ...asked.view.turn, seat: 1 };
  const discard = score({ ...asked, view: { ...asked.view, turn } }, card(four[0]));
  expect(discard).toBeGreaterThan(-1_000);
  expect(discard).toBeLessThan(-20);
  // Over: the view of the second result is scored as any other.
  const over = request({}, "build", { colonists: 7 }, [egregore]);
  const view = { ...over.view, extraRound: { ...round, turnsLeft: 0 } };
  expect(score({ ...over, view }, build(egregore))).toBe(WIN);
});

test("on the last turn it does not give the Credits goal for a third Influence", () => {
  const reform = "ks-inf-credit-reform";
  const value = (credits: number) => {
    const held = four.slice(0, 2);
    const input = request({ kickstarter: true }, "draft", { credits }, held, [reform]);
    const extraRound = { turnsLeft: 1, previousWinners: [0] };
    return score({ ...input, view: { ...input.view, extraRound } }, card(reform));
  };
  // Drafting it costs every player 3 Credits: from 20 or 22 the goal is lost, from 23 it is not.
  expect(value(20)).toBeLessThan(0);
  expect(value(22)).toBeLessThan(0);
  expect(value(23)).toBeGreaterThan(0);
  expect(value(23) - value(22)).toBe(60);
});

test("the Jev prompt tells of the count at the end of the round", () => {
  const rules = (config: object) => {
    const input = request(config, "agent", {});
    const prompt = buildPrompt({
      ...input,
      view: { ...input.view, extraRound: { turnsLeft: 2, previousWinners: [0, 1] } },
      decision: { ...input.decision, options: [{ id: "go_on", label: "Go on" }] },
    });
    if (prompt === "too many") throw new Error("Expected a prompt");
    return prompt.state.rules;
  };
  const plainRules = rules({});
  expect(plainRules).toContain("already ended once, won by seat 0 and seat 1");
  expect(plainRules).toContain("turns left, with the current one: 2");
  expect(plainRules).toContain("If nobody meets a goal then");
  expect(plainRules).toContain("for every player and not only the one on turn");
  expect(plainRules).not.toMatch(/Win by|wins only/);
  const all = rules({ twoGoals: true, noInfluenceVictory: true });
  expect(all).toContain("If nobody meets at least two goals then");
  expect(all).toContain("holding 4 Influences is no victory goal");
});

const combinations = [0, 1, 2, 3, 4, 5, 6, 7].map((bits) => ({
  ...(bits & 1 ? { twoGoals: true } : {}),
  ...(bits & 2 ? { biggerBase: true } : {}),
  ...(bits & 4 ? { noInfluenceVictory: true } : {}),
}));

it.each(combinations)("two built-in players finish a game with %o", async (rules) => {
  for (const seed of ["house-bots:0", "house-bots:1"]) {
    const makers = [0, 1].map((seat) => builtinMaker(seed, seat));
    let state = startGame({ ...plain, ...rules }, seed).state;
    while (state.pending !== null && state.turn.number <= TURN_CAP) {
      const { seat, id } = state.pending;
      const option = await makers[seat].decide(
        { view: viewFor(state, seat), decision: state.pending, seat, events: [] },
        AbortSignal.abort(),
      );
      const applied = applyChoice(state, { seat, decision: id, option });
      if (!applied.ok) throw new Error(applied.error.message);
      state = applied.state;
    }
    expect(state.result?.reason).toBe("victory");
    // The same players go on for one more turn each.
    const { problems } = await playRound(state, (decision, at) => {
      const { seat } = decision;
      const view = viewFor(at, seat);
      return makers[seat].decide({ view, decision, seat, events: [] }, AbortSignal.abort());
    });
    expect(problems).toEqual([]);
  }
});
