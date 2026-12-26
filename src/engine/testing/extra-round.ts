// Test support: play the round of rules R15.5 to R15.9 after a victory and
// check all that must hold in it. Engine and bot tests use it.

import { cardById } from "../catalogue.ts";
import { eventFor, type GameEvent } from "../events.ts";
import { continueGame } from "../game.ts";
import { applyChoice } from "../index.ts";
import type { CardInstanceId, Choice, GameState, PendingDecision, Seat } from "../state.ts";
import { viewFor } from "../view.ts";

/** Every place a card can be (R2.3), as one sorted list of instance ids. */
export function cardsEverywhere(state: GameState): string {
  return [
    ...state.deck,
    ...state.discard,
    ...state.supply,
    ...state.play,
    ...state.removedStations,
    ...state.hands.flat(),
    ...state.bases.flatMap((base) => [base.station.card, ...base.modules.map(({ card }) => card)]),
  ]
    .sort()
    .join(" ");
}

/** As `Picker`, and a player that takes its time will do. */
type Chooser = (pending: PendingDecision, state: GameState) => string | Promise<string>;

export interface PlayedRound {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly choices: readonly Choice[];
}

/** Goes on after a victory and plays until the game has a result again. */
export async function playRound(
  ended: GameState,
  pick: Chooser,
): Promise<PlayedRound & { problems: string[] }> {
  const before = JSON.stringify(ended);
  const problems: string[] = [];
  const opened = continueGame(ended);
  if (JSON.stringify(ended) !== before) problems.push("The finished state was changed");
  let state = opened.state;
  const events = [...opened.events];
  problems.push(...toldInEvents(ended, state, events));
  const choices: Choice[] = [];
  const dealt = cardsEverywhere(ended);
  for (;;) {
    if (cardsEverywhere(state) !== dealt) problems.push("A card is lost or doubled");
    problems.push(...toldInViews(state));
    if (state.result !== null || state.pending === null) break;
    const { id, seat } = state.pending;
    const choice = { seat, decision: id, option: await pick(state.pending, state) };
    const applied = applyChoice(state, choice);
    if (!applied.ok) throw new Error(applied.error.message);
    choices.push(choice);
    events.push(...applied.events);
    problems.push(...toldInEvents(state, applied.state, applied.events));
    state = applied.state;
  }
  problems.push(...problemsOfRound(ended, state, events));
  return { state, events, choices, problems };
}

/** Cards in the hidden zones that a view of someone else names. */
function toldInViews(state: GameState): string[] {
  return [null, ...state.hands.keys()].flatMap((viewer) => {
    const view = viewFor(state, viewer);
    // Every string of the view: `pending` has options for its own seat only.
    const text = new Set(JSON.stringify(view).match(/"[^"]*"/g));
    const told = (card: CardInstanceId) => text.has(`"${card}"`);
    const hands = state.hands.flatMap((hand, seat) => (seat === viewer ? [] : hand));
    const deck = transparent(state) ? state.deck.slice(1) : state.deck;
    const discard = transparent(state) ? state.discard : [];
    return [...hands, ...deck, ...discard]
      .filter(told)
      .map((card) => `Seat ${String(viewer)} is told of ${card}`);
  });
}

/** R12.11, R12.12, from the Supply itself and not from what a view says. */
const transparent = (state: GameState): boolean =>
  state.supply.some((card) => state.cards[card] === "ks-inf-transparency");

/** Draws and hands looked at that the events from `before` to `after` name to someone else. */
function toldInEvents(before: GameState, after: GameState, events: readonly GameEvent[]): string[] {
  const open = transparent(before) || transparent(after);
  return [null, ...after.hands.keys()].flatMap((viewer) =>
    events.flatMap((event) => {
      const told = eventFor(event, viewer);
      const names =
        (told?.type === "card_drawn" && "card" in told && told.seat !== viewer && !open) ||
        (told?.type === "hand_seen" && "cards" in told && told.looker !== viewer);
      return names ? [`Seat ${String(viewer)} is told of a ${event.type}`] : [];
    }),
  );
}

function problemsOfRound(
  ended: GameState,
  state: GameState,
  events: readonly GameEvent[],
): string[] {
  const { seats } = ended.config;
  const problems: string[] = [];
  const expected = (what: string, actual: unknown, wanted: unknown) => {
    const [is, should] = [JSON.stringify(actual), JSON.stringify(wanted)];
    if (is !== should) problems.push(`${what}: ${is}, not ${should}`);
  };
  // Exactly one turn for each player, from the next seat clockwise; fewer only at the step limit.
  const turns = events.flatMap((event) =>
    event.type === "turn_started" ? [[event.turn, event.seat]] : [],
  );
  const order = Array.from({ length: seats }, (_, index) => [
    ended.turn.number + index + 1,
    (ended.turn.seat + index + 1) % seats,
  ]);
  const stopped = state.result?.reason === "step_limit";
  expected("Turns", turns, stopped ? order.slice(0, turns.length) : order);
  // One end, and nothing after it.
  expected("Ends", events.filter(({ type }) => type === "game_ended").length, 1);
  expected("Last event", events.at(-1)?.type, "game_ended");
  // An Agent of the turn that was cut off goes to the Discard pile once, before anything else.
  const first = events.findIndex(({ type }) => type === "turn_started");
  expected(
    "Agents put away",
    events
      .slice(0, first)
      .flatMap((event) => (event.type === "agent_discarded" ? [event.card.instance] : [])),
    ended.play,
  );
  // Shuttle Credits are paid once per arrival, also over the end before the round.
  const arrivals = events.flatMap((event) =>
    event.type === "shuttles_arrived" ? [event.turn] : [],
  );
  expected("Arrivals", arrivals.length, new Set(arrivals).size);
  if (ended.turn.step === "shuttle")
    expected("Paid again", arrivals.includes(ended.turn.number), false);
  // Influences are revealed at the end alone, and to everyone alike.
  const reveals = events.flatMap((event, index) =>
    event.type === "influences_revealed" ? [{ event, index }] : [],
  );
  expected(
    "Reveals",
    reveals.map(({ index }) => index),
    reveals.map((_, index) => events.length - 1 - reveals.length + index),
  );
  const four = state.hands.flatMap((hand, seat) => {
    const cards = hand
      .filter((card) => cardById(state.cards[card]).type === "influence")
      .map((instance) => ({ instance, cardId: state.cards[instance] }));
    const counts = cards.length >= 4 && !state.config.noInfluenceVictory && !stopped;
    return counts ? [{ seat, cards }] : [];
  });
  for (const viewer of [null, ...state.hands.keys()]) {
    const told = events.flatMap((event) => {
      const seen = eventFor(event, viewer);
      return seen?.type === "influences_revealed" ? [{ seat: seen.seat, cards: seen.cards }] : [];
    });
    expected(`Reveals to ${String(viewer)}`, told, four);
  }
  return problems;
}
