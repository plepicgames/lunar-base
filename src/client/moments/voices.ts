// The sound of each event (architecture, Moments). A voice says which sound an
// event makes for the player of this browser, or none.

import { FANCY_MS, MOTION_MS } from "./flight.ts";
import type { SoundName } from "./sound.ts";
import type { TableEvent } from "./stage.ts";

type Voice<K extends TableEvent["type"]> = (
  event: Extract<TableEvent, { readonly type: K }>,
  you: number | null,
) => SoundName | null;

export type Voices = { readonly [K in TableEvent["type"]]?: Voice<K> };

export const VOICES: Voices = {
  // Your own turn calls you; the turn of another player is silent.
  turn_started: ({ seat }, you) => (seat === you ? "your-turn" : null),
  shuttles_arrived: () => "shuttles",
  supply_dealt: () => "deal",
  deck_reshuffled: () => "shuffle",

  card_drafted: () => "card-slide",
  card_drawn: () => "card-slide",
  card_discarded: () => "card-shove",
  agent_discarded: () => "card-shove",
  agent_played: () => "agent",
  module_built: () => "card-place",
  station_flipped: () => "flip",

  // A Resell is heard as its credit: the card that goes makes no second sound.
  card_resold: () => "coins-gain",
  credits_changed: ({ delta }) => (delta === 0 ? null : delta > 0 ? "coins-gain" : "coins-pay"),
  credits_lost: () => "coins-lost",
  credits_stolen: () => "coins-stolen",

  module_stolen: () => "module-stolen",
  action_blocked: () => "blocked",
  stations_exchanged: () => "exchange",
  hand_seen: () => "look",

  extra_round_started: () => "one-more",
  // Only a victory is a win: a game that a limit stopped ends without a sound.
  game_ended: ({ reason }) => (reason === "victory" ? "win" : null),
};

/** The sound of `event`, if it has one. */
export function voiceOf(voices: Voices, event: TableEvent, you: number | null): SoundName | null {
  const voice = voices[event.type] as Voice<TableEvent["type"]> | undefined;
  return voice?.(event, you) ?? null;
}

/** How long after a card-place sample starts its loudest point comes, in ms. */
const PLACE_PEAK_MS = 185;

/**
 * How many seconds after its event `sound` is played. A Module is heard when
 * it touches the table: its card is in the air until then, longer with the
 * fancy visuals on.
 */
export function leadOf(sound: SoundName, fancy: boolean): number {
  if (sound !== "card-place") return 0;
  return ((fancy ? FANCY_MS : MOTION_MS) - PLACE_PEAK_MS) / 1000;
}
