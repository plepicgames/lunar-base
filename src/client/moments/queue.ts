// When each moment of an update starts. The events of one update happened one
// after another, so their moments start one after another, a step apart. A
// burst of updates must not leave the table minutes behind the game: nothing
// starts later than `MAX_LAG_MS` after its update arrived.

export const STEP_MS = 140;
export const MAX_LAG_MS = 1200;

export interface Slots {
  /** The start of each moment, in the clock of `now`. */
  readonly times: readonly number[];
  /** The earliest start of the next update's first moment. */
  readonly cursor: number;
}

/** The starts of `count` moments that arrive at `now`, after those that end at `cursor`. */
export function slots(cursor: number, now: number, count: number): Slots {
  const latest = now + MAX_LAG_MS;
  const first = Math.max(now, cursor);
  const times = Array.from({ length: count }, (_, index) =>
    Math.min(first + index * STEP_MS, latest),
  );
  const last = times.at(-1);
  return { times, cursor: last === undefined ? first : Math.min(last + STEP_MS, latest) };
}
