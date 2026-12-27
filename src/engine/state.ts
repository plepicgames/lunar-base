import type { Base } from "./base.ts";
import type { CatalogueConfig } from "./catalogue.ts";
import type { RngState } from "./rng.ts";

export type Seat = number;
export type CardInstanceId = string;

export interface GameConfig extends CatalogueConfig {
  readonly startingSeat?: Seat;
  // House rules (R15). A setting that is off is not in the config at all.
  /** Two victory conditions at the same moment win, not one. */
  readonly twoGoals?: boolean;
  /** 30 Credits, 12 colonists or 6 achievements. */
  readonly biggerBase?: boolean;
  /** 4 Influences do not win. Never set without Influences. */
  readonly noInfluenceVictory?: boolean;
}

export type HouseRules = Pick<GameConfig, "twoGoals" | "biggerBase" | "noInfluenceVictory">;

/** Extensible frame/option data must remain serializable without an adapter. */
export type JsonValue =
  null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** One unit of work on the resolution stack; `loop.ts` steps it by its kind. */
export interface Frame {
  readonly id: string;
  readonly kind: string;
  readonly [key: string]: JsonValue;
}

export interface DecisionOption {
  readonly id: string;
  readonly label: string;
  readonly [key: string]: JsonValue;
}

export interface PendingDecision {
  readonly id: string;
  readonly seat: Seat;
  readonly kind: string;
  readonly options: readonly DecisionOption[];
}

export interface Choice {
  readonly seat: Seat;
  readonly decision: string;
  readonly option: string;
}

export type TurnStep = "agent" | "main_action" | "shuttle";

export interface Turn {
  readonly number: number;
  readonly seat: Seat;
  readonly step: TurnStep;
  readonly work: number;
}

export interface GameResult {
  readonly reason: "victory" | "step_limit";
  readonly winners: readonly Seat[];
  /** Number of victory conditions met by each seat (R11.3). */
  readonly scores: readonly number[];
}

/** One more turn each after a victory (R15.5): it is in the state from the first continuation on. */
export interface ExtraRound {
  /** The number of the round's last turn. */
  readonly lastTurn: number;
  /** Who had won before the round. */
  readonly previousWinners: readonly Seat[];
}

/** Authoritative private state. Only per-seat views may leave the server. */
export interface GameState {
  readonly config: GameConfig;
  readonly cards: Readonly<Record<CardInstanceId, string>>;
  /** Top of the Deck is index 0. */
  readonly deck: readonly CardInstanceId[];
  readonly discard: readonly CardInstanceId[];
  readonly supply: readonly CardInstanceId[];
  readonly hands: readonly (readonly CardInstanceId[])[];
  readonly play: readonly CardInstanceId[];
  readonly removedStations: readonly CardInstanceId[];
  readonly bases: readonly Base[];
  readonly credits: readonly number[];
  readonly turn: Turn;
  readonly stack: readonly Frame[];
  readonly pending: PendingDecision | null;
  /** Frames pushed and decisions asked so far: the source of their ids. */
  readonly counters: { readonly frames: number; readonly decisions: number };
  readonly rng: RngState;
  readonly influencesInGame: readonly string[];
  readonly result: GameResult | null;
  /** Absent, not undefined, in a game that never went on after its end. */
  readonly extraRound?: ExtraRound;
}
