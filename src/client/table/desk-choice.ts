// The one way a choice leaves the desktop tables (architecture, Behaviour, "No choice by
// accident"). One click still sends. A decision is answered once, and for a moment after the next
// one appears a pointer cannot answer it, because the second press of a double click would land on
// it. Only sending is guarded: reading a card, turning a Module or choosing a Station is not.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent, RefObject } from "react";
import type { ErrorMessage } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { yourDecision } from "./card-options.ts";

/** A pointer answers a decision that follows your choice only this long after it appeared. */
export const DESK_ARM_MS = 250;

/** Sends one choice. False says that it was not sent. */
export type OnDecide = (decision: string, option: string) => boolean | undefined;

export interface DeskChoice {
  /** Sends `option` of `decision` unless the rules above forbid it. */
  readonly decide: (decision: string, option: string) => void;
  /** For the element around every control that sends. It has `data-arming` while pointers wait. */
  readonly guard: {
    readonly ref: RefObject<HTMLDivElement | null>;
    readonly onPointerDownCapture: () => void;
    readonly onPointerCancelCapture: () => void;
    readonly onKeyDownCapture: (event: KeyboardEvent) => void;
    readonly onClickCapture: (event: MouseEvent) => void;
  };
}

interface Press {
  /** Your decision when the pointer went down. */
  readonly decision: string | null;
  /** It went down too early, or the connection dropped since: it answers nothing. */
  readonly dead: boolean;
}

export function useDeskChoice(
  game: GameState,
  onDecide: OnDecide,
  interrupted: boolean,
  refusal: ErrorMessage | null,
): DeskChoice {
  const asked = game.view.result === null ? yourDecision(game.view) : null;
  const decision = asked?.id ?? null;
  const ref = useRef<HTMLDivElement>(null);
  /** The decision that was answered and may not be answered again. */
  const sent = useRef<string | null>(null);
  /** The decision you answered last, until the next one of yours appears. */
  const answered = useRef<string | null>(null);
  /** Runs while a pointer has to wait. */
  const timer = useRef<number | undefined>(undefined);
  const press = useRef<Press | null>(null);
  /** The last key pressed was Enter, held down so long that it repeats. */
  const held = useRef(false);
  /** The click that is being handled may not send. */
  const refused = useRef(false);

  // Before the browser paints: the wait starts when the new decision can first be seen.
  useLayoutEffect(() => {
    if (interrupted) {
      // The choice may be lost with the connection, so the decision may be answered again.
      sent.current = null;
      if (press.current !== null) press.current = { ...press.current, dead: true };
      return;
    }
    if (decision === null || answered.current === null || answered.current === decision) return;
    answered.current = null;
    window.clearTimeout(timer.current);
    ref.current?.setAttribute("data-arming", "");
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      ref.current?.removeAttribute("data-arming");
    }, DESK_ARM_MS);
  }, [decision, interrupted]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  // The server refused the choice, so it may be made again. A stale one was of a decision now gone.
  useEffect(() => {
    if (refusal !== null && refusal.code !== "stale_decision") sent.current = null;
  }, [refusal]);

  return {
    decide: (id, option) => {
      if (refused.current || interrupted || sent.current === id) return;
      if (asked?.id !== id || !asked.options.some((offered) => offered.id === option)) return;
      // Before the send: nothing may answer again while it is on its way.
      const before = answered.current;
      sent.current = id;
      answered.current = id;
      if (onDecide(id, option) !== false) return;
      sent.current = null;
      answered.current = before;
    },
    guard: {
      ref,
      onPointerDownCapture: () => {
        held.current = false;
        press.current = { decision, dead: interrupted || timer.current !== undefined };
      },
      onPointerCancelCapture: () => {
        press.current = null;
      },
      onKeyDownCapture: (event) => {
        press.current = null;
        held.current = event.key === "Enter" && event.repeat;
      },
      onClickCapture: (event) => {
        // A click without a press and without a count is the keyboard's or an assistive tool's.
        const pointer = press.current !== null || event.detail !== 0;
        const down = press.current ?? { decision, dead: false };
        refused.current =
          held.current ||
          (pointer && (down.dead || down.decision !== decision || timer.current !== undefined));
        press.current = null;
        held.current = false;
      },
    },
  };
}
