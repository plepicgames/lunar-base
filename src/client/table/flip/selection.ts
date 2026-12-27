// What a Flip lets you choose, and the Stations chosen so far, on both tables (architecture,
// Behaviour). The option with exactly the Stations chosen is the answer. Nothing here sends.

import { createContext, useState } from "react";
import type { GameView } from "../../../protocol/messages.ts";
import type { Asked, Option } from "../card-options.ts";

/** An option and the seats whose Stations it Flips. */
interface StationSet {
  readonly option: Option;
  readonly seats: readonly number[];
}

export interface Flip {
  readonly decision: string;
  readonly sets: readonly StationSet[];
  /** Options that no set of Stations on the table stands for. */
  readonly others: readonly Option[];
  /** The seats that an option names. */
  readonly offered: ReadonlySet<number>;
  /** The fewest and the most Stations that one option Flips: from 0 on you may choose none. */
  readonly fewest: number;
  readonly most: number;
}

type Chosen = ReadonlySet<number>;

/** The seats of an option, or null when it does not list seats of this game. */
export function seatsOf({ seats }: Option, players: GameView["players"]): readonly number[] | null {
  if (!Array.isArray(seats)) return null;
  const known = seats.filter((seat): seat is number => players.some((p) => p.seat === seat));
  return known.length === seats.length ? [...new Set(known)] : null;
}

/** What your Flip offers, or null when that is not what is asked of you. */
export function flipOf(view: GameView, asked: Asked | null): Flip | null {
  if (asked?.kind !== "flip") return null;
  const sets: StationSet[] = [];
  const others: Option[] = [];
  for (const option of asked.options) {
    const seats = seatsOf(option, view.players);
    if (seats === null) others.push(option);
    else sets.push({ option, seats });
  }
  const sizes = sets.map(({ seats }) => seats.length);
  return {
    decision: asked.id,
    sets,
    others,
    offered: new Set(sets.flatMap(({ seats }) => seats)),
    fewest: Math.min(...sizes),
    most: Math.max(...sizes),
  };
}

/** The set of exactly these Stations, or undefined when no option Flips them. */
export const setOf = ({ sets }: Flip, chosen: Chosen) =>
  sets.find(({ seats }) => seats.length === chosen.size && seats.every((seat) => chosen.has(seat)));

/** Every place is taken: no other Station can be chosen. A single one moves instead. */
export const isFull = ({ most }: Flip, chosen: Chosen) => most > 1 && chosen.size >= most;

/** The Stations chosen after a press on the one of `seat`. */
export function toggled(flip: Flip, chosen: Chosen, seat: number): Chosen {
  if (chosen.has(seat)) return new Set([...chosen].filter((other) => other !== seat));
  if (flip.most === 1) return new Set([seat]);
  return isFull(flip, chosen) ? chosen : new Set([...chosen, seat]);
}

/** "two Stations", or "one more Station". */
export const stations = (count: number, more = "") =>
  `${["no", "one", "two"][count] ?? String(count)}${more} ${count === 1 ? "Station" : "Stations"}`;

/** What to do while no option Flips the Stations chosen. */
export function toChoose({ fewest, most }: Flip, { size }: Chosen): string {
  if (fewest !== most) return "Choose Stations";
  return `Choose ${size > 0 && size < most ? stations(most - size, " more") : stations(most)}`;
}

type Stations = readonly [chosen: Chosen, choose: (seats: Chosen) => void];

/** The Stations chosen for your Flip, which `Table` keeps for whichever table is drawn. */
export const StationsContext = createContext<Stations>([new Set(), () => undefined]);

/** The Stations chosen for `decision`, and how to choose others. The next one starts with none. */
export function useStations(decision: string | null): Stations {
  const [selection, setSelection] = useState({ decision, seats: new Set() as Chosen });
  return [
    selection.decision === decision ? selection.seats : new Set(),
    (seats) => {
      setSelection({ decision, seats });
    },
  ];
}
