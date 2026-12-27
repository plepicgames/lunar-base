// The sound of each event (architecture, Moments). A voice says which sound an
// event makes for the player of this browser, or none.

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
};

/** The sound of `event`, if it has one. */
export function voiceOf(voices: Voices, event: TableEvent, you: number | null): SoundName | null {
  const voice = voices[event.type] as Voice<TableEvent["type"]> | undefined;
  return voice?.(event, you) ?? null;
}
