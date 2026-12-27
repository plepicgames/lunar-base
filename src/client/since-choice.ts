// Where the log stood at your last choice, for the divider "Since your last choice" of both tables
// (architecture, Behaviour). Kept above the choice of the table, so that a window that turns from
// one table to the other keeps it.

import { useState } from "react";
import type { ErrorMessage } from "../protocol/messages.ts";
import type { GameState } from "./connection.ts";
import type { Sending } from "./sending.ts";

/** All events of the log so far, with those that were let go. */
const countOf = ({ log, dropped = 0 }: GameState) => dropped + log.length;

/** Where the log stood at your choices. */
interface Marks {
  /** The choice that is on its way, and how many events the log had when you made it. */
  readonly sent: { readonly decision: string; readonly at: number } | null;
  /** The same number for each choice that the game went on from. The divider lies at the last. */
  readonly accepted: readonly number[];
  /** What was seen last: how long the log was, and the refusal. */
  readonly lines: number;
  readonly refusal: ErrorMessage | null;
}

/**
 * The marks after an update. No event says that a choice was accepted. It was when the game goes on
 * from its decision and no refusal came. When the connection drops or the history is replaced, no
 * place in the log is certain any more.
 *
 * A refusal does not name its decision, but the order of the messages tells: the server refuses a
 * choice as stale only after the update that went on from its decision. So a stale one is never of
 * the choice on its way, but of one before it that seemed accepted.
 */
function follow(
  marks: Marks,
  game: GameState,
  decision: string | null,
  interrupted: boolean,
  refusal: ErrorMessage | null,
): Marks {
  const lines = countOf(game);
  let { sent, accepted } = marks;
  const refused = refusal !== null && refusal !== marks.refusal;
  const wentOn = sent !== null && sent.decision !== decision;
  if (interrupted || game.view.you === null || lines < marks.lines) {
    sent = null;
    if (accepted.length > 0) accepted = [];
  } else if (refused && wentOn) {
    // Seen at once they have no order: rather no divider than a wrong one.
    sent = null;
    accepted = [];
  } else if (refused) {
    if (refusal.code === "stale_decision") accepted = accepted.slice(0, -1);
    else sent = null;
  } else if (sent !== null && wentOn) {
    accepted = [...accepted, sent.at];
    sent = null;
  }
  const same =
    sent === marks.sent &&
    accepted === marks.accepted &&
    lines === marks.lines &&
    refusal === marks.refusal;
  return same ? marks : { sent, accepted, lines, refusal };
}

interface SinceChoice {
  /** The same, and it marks the place of each choice that it sends. */
  readonly sending: Sending;
  /**
   * The place in `game.log` of the first event after your last accepted choice, or null. It is the
   * first place after a choice older than all of them.
   */
  readonly sinceChoice: number | null;
}

export function useSinceChoice(
  game: GameState,
  sending: Sending,
  /** The server's latest refusal of a choice, a new object each time, or null. */
  refusal: ErrorMessage | null,
): SinceChoice {
  const lines = countOf(game);
  const [marks, setMarks] = useState<Marks>({ sent: null, accepted: [], lines, refusal });
  // While drawing, so the divider comes with the first event after it and not a moment later.
  const now = follow(marks, game, sending.decision, sending.interrupted, refusal);
  if (now !== marks) setMarks(now);
  const place = now.accepted.at(-1);
  return {
    sending: {
      ...sending,
      send: (decision, option) => {
        const went = sending.send(decision, option);
        if (went) setMarks((last) => ({ ...last, sent: { decision, at: lines } }));
        return went;
      },
    },
    sinceChoice: place === undefined ? null : Math.max(0, place - (game.dropped ?? 0)),
  };
}
