// What of a long name must stay in sight where there is no room for all of it (architecture, Screens).

import { endsInSeat } from "./decisions.ts";

/** Names that begin with these many letters alike could look the same once their end is cut. */
const ALIKE = 4;

/** A name in three parts: `key` is never cut. It is empty when the beginning says enough. */
export interface NameParts {
  readonly head: string;
  readonly key: string;
  readonly rest: string;
}

/** The parts of `name` among the names of a game, no two of which are the same. */
export function nameParts(name: string, names: readonly string[]): NameParts {
  const start = (one: string) => one.slice(0, ALIKE).toLowerCase();
  const group = names.filter((one) => start(one) === start(name));
  if (group.length < 2) return { head: name, key: "", rest: "" };
  const longest = Math.max(...group.map((one) => one.length));
  for (let size = 1; size <= longest; size += 1) {
    for (let at = 0; at + size <= longest; at += 1) {
      if (new Set(group.map((one) => one.slice(at, at + size))).size < group.length) continue;
      // The seat behind a shared name is one word, and one or two last letters are no part of their own.
      const from = endsInSeat(name) ? Math.min(at, name.lastIndexOf("(")) : at;
      const to = name.length - at - size < 3 ? name.length : at + size;
      return { head: name.slice(0, from), key: name.slice(from, to), rest: name.slice(to) };
    }
  }
  return { head: name, key: "", rest: "" };
}
