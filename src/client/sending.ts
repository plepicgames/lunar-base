// The one way a choice, and the wish to leave or to go on after the end, go out to the server, above
// the choice of the table: a window that turns from one table to the other keeps what is on its way.
// Each is sent once. It may be sent again when it did not go out, when the server refused it, or
// when the connection dropped, for then it may be lost.

import { useEffect, useReducer, useRef } from "react";
import type { ErrorCode, ErrorMessage, GameView } from "../protocol/messages.ts";
import { endOf } from "./going-on.ts";
import { yourDecision } from "./table/card-options.ts";

/** Sends one message. False says that it was not sent. */
// biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing serves too
export type Send<Args extends unknown[] = []> = (...args: Args) => boolean | void;

/** The warning of both tables before a player leaves a running game. */
export const LEAVE_WARNING =
  "You cannot come back to this game. If other people are still playing, a non-human player takes your seat and plays it to the end.";

/** Lets one message a name out at a time. */
function useOnce(interrupted: boolean) {
  /** The name of what is on its way. A second press may come before the next drawing. */
  const sent = useRef<string | null>(null);
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const release = () => {
    sent.current = null;
    redraw();
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the connection drops
  useEffect(() => {
    if (interrupted) release();
  }, [interrupted]);
  return {
    sent,
    release,
    /** Says whether the message went out. */
    send: (name: string, message: Send): boolean => {
      if (interrupted || sent.current === name) return false;
      sent.current = name;
      if (message() === false) sent.current = null;
      redraw();
      return sent.current !== null;
    },
  };
}

export interface Sending {
  /** The id of your pending decision, or null while nothing is asked of you. */
  readonly decision: string | null;
  /** Whether a choice of that decision is on its way. */
  readonly sent: boolean;
  /** The connection is down: nothing can be sent. */
  readonly interrupted: boolean;
  /** Sends `option` of `decision` if it is asked, offered and not answered. Says whether it did. */
  readonly send: (decision: string, option: string) => boolean;
}

const OF_A_CHOICE: ReadonlySet<ErrorCode> = new Set([
  "not_your_decision",
  "stale_decision",
  "bad_option",
]);

/** The refusal when it is of a choice: a late one of something sent from the lobby is not. */
export const choiceRefusal = (error: ErrorMessage | null): ErrorMessage | null =>
  error !== null && OF_A_CHOICE.has(error.code) ? error : null;

export function useSending(
  view: GameView,
  onDecide: Send<[decision: string, option: string]>,
  interrupted: boolean,
  /** The server's latest refusal of a choice, a new object each time, or null. */
  refusal: ErrorMessage | null,
): Sending {
  const once = useOnce(interrupted);
  const asked = view.result === null ? yourDecision(view) : null;
  const decision = asked?.id ?? null;
  // A stale refusal was of a decision now gone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once for each refusal
  useEffect(() => {
    if (refusal !== null && refusal.code !== "stale_decision") once.release();
  }, [refusal]);
  return {
    decision,
    sent: decision !== null && once.sent.current === decision,
    interrupted,
    send: (id, option) =>
      decision === id &&
      asked?.options.some((offered) => offered.id === option) === true &&
      once.send(id, () => onDecide(id, option)),
  };
}

export interface Leaving {
  /** It is on its way, or the connection is down. */
  readonly disabled: boolean;
  /** Says whether it was sent. The screen stays until the server answers. */
  readonly leave: () => boolean;
}

export interface Continuing {
  /** It is on its way, or the connection is down. */
  readonly disabled: boolean;
  /** Asks for one more turn each. Says whether it was sent. */
  readonly goOn: () => boolean;
}

/** One more turn each after a victory, asked once for each end. Null where you cannot ask for it. */
export function useContinuing(
  view: GameView,
  onContinue: Send<[turn: number]>,
  interrupted: boolean,
  /** The server's latest refusal of anything, a new object each time, or null. */
  refusal: ErrorMessage | null,
): Continuing | null {
  const { sent, send, release } = useOnce(interrupted);
  const { you, result, turn } = view;
  const end = endOf(view);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once for each refusal
  useEffect(() => {
    if (refusal !== null) release();
  }, [refusal]);
  if (you === null || end === null || result?.reason !== "victory") return null;
  return {
    disabled: interrupted || sent.current === end,
    goOn: () => send(end, () => onContinue(turn.number)),
  };
}

/** `game` is the one you are in, waiting or playing, or null: its start does not open the lock. */
export function useLeaving(game: string | null, onLeave: Send, interrupted: boolean): Leaving {
  const { sent, send, release } = useOnce(interrupted);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when you come to another game or to none
  useEffect(release, [game]);
  return {
    disabled: interrupted || sent.current !== null,
    leave: () => send("leave", onLeave),
  };
}
