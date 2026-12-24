// The one way a choice leaves the desktop tables (architecture, Behaviour, "No choice by
// accident"). One click still sends. A decision is answered once, and for a moment after the next
// one appears a pointer cannot answer it, because the second press of a double click would land on
// it. Only sending is guarded: reading a card, turning a Module or choosing a Station is not.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent, RefObject } from "react";
import type { ErrorMessage } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { yourDecision } from "./card-options.ts";

/** A pointer answers a decision that follows your choice only this long after it appeared. */
export const DESK_ARM_MS = 250;

/** Sends one choice. False says that it was not sent. */
// biome-ignore lint/suspicious/noConfusingVoidType: a callback that returns nothing serves too
export type OnDecide = (decision: string, option: string) => boolean | void;

export interface DeskChoice {
  /** Sends `option` of `decision` unless the rules above forbid it. */
  readonly decide: (decision: string, option: string) => void;
  /** For the element around every control that sends. It has `data-arming` while pointers wait. */
  readonly guard: {
    readonly ref: RefObject<HTMLDivElement | null>;
    readonly onPointerDownCapture: (event: PointerEvent) => void;
    readonly onPointerUpCapture: (event: PointerEvent) => void;
    readonly onPointerCancelCapture: (event: PointerEvent) => void;
    readonly onKeyDownCapture: (event: KeyboardEvent) => void;
    readonly onClickCapture: (event: MouseEvent) => void;
  };
}

/** Where one mouse, pen or finger went down. Neither a key nor another pointer changes it. */
interface Press {
  /** Your decision when the pointer went down. */
  readonly decision: string | null;
  /** It went down too early, or the connection dropped since: it answers nothing. */
  dead: boolean;
  /** It went up again. Its click, if there is one, is still to come. */
  up: boolean;
}

/**
 * For a dialog that opens by itself, maybe under the second press of a double click: a pointer
 * presses nothing in it for its first moment, nor with a press that began then. The keyboard and
 * assistive technology have no wait. It has `data-arming` meanwhile.
 */
export function useArming<Root extends HTMLElement>() {
  const ref = useRef<Root>(null);
  const ready = useRef(Infinity);
  /** The pointers that went down too early. */
  const early = useRef(new Set<number>());
  useLayoutEffect(() => {
    const root = ref.current;
    ready.current = performance.now() + DESK_ARM_MS;
    root?.setAttribute("data-arming", "");
    const timer = window.setTimeout(() => {
      root?.removeAttribute("data-arming");
    }, DESK_ARM_MS + 1);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);
  return {
    ref,
    onPointerDownCapture: ({ pointerId }: PointerEvent) => {
      if (performance.now() < ready.current) early.current.add(pointerId);
      else early.current.delete(pointerId);
    },
    onClickCapture: (event: MouseEvent) => {
      if (event.detail === 0) return;
      // Not every browser says which pointer clicked: then every press must be a good one.
      const id = (event.nativeEvent as Partial<globalThis.PointerEvent>).pointerId;
      const bad = id === undefined ? early.current.size > 0 : early.current.has(id);
      if (!bad && performance.now() >= ready.current) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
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
  /** The time from which a pointer may answer, on the clock of `performance.now`. */
  const ready = useRef(0);
  /** Takes `data-arming` away. A busy page may run it late, so it decides nothing. */
  const timer = useRef<number | undefined>(undefined);
  /** The presses by the id of their pointer. */
  const presses = useRef(new Map<number, Press>());
  /** The last key pressed was Enter, held down so long that it repeats. */
  const held = useRef(false);
  /** The click that is being handled may not send. */
  const refused = useRef(false);

  // Before the browser paints: the wait starts when the new decision can first be seen.
  useLayoutEffect(() => {
    if (interrupted) {
      // The choice may be lost with the connection, so the decision may be answered again.
      sent.current = null;
      for (const press of presses.current.values()) press.dead = true;
      return;
    }
    if (decision === null || answered.current === null || answered.current === decision) return;
    answered.current = null;
    ready.current = performance.now() + DESK_ARM_MS;
    window.clearTimeout(timer.current);
    ref.current?.setAttribute("data-arming", "");
    // A timer may run a part of a millisecond early: never before a pointer may answer.
    timer.current = window.setTimeout(() => {
      ref.current?.removeAttribute("data-arming");
    }, DESK_ARM_MS + 1);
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
      onPointerDownCapture: ({ pointerId }) => {
        held.current = false;
        // What went up before gave no click, as after a drag.
        for (const [id, { up }] of presses.current) if (up) presses.current.delete(id);
        const dead = interrupted || performance.now() < ready.current;
        presses.current.set(pointerId, { decision, dead, up: false });
      },
      onPointerUpCapture: ({ pointerId }) => {
        const press = presses.current.get(pointerId);
        if (press !== undefined) press.up = true;
      },
      onPointerCancelCapture: ({ pointerId }) => {
        presses.current.delete(pointerId);
      },
      onKeyDownCapture: (event) => {
        held.current = event.key === "Enter" && event.repeat;
      },
      onClickCapture: ({ detail, nativeEvent }) => {
        const all = presses.current;
        // Not every browser says which pointer clicked: then every press must be a good one.
        const id = (nativeEvent as Partial<globalThis.PointerEvent>).pointerId;
        const own = id === undefined ? undefined : all.get(id);
        const from = own === undefined ? [...all.values()] : [own];
        const bad = from.some((press) => press.dead || press.decision !== decision);
        // The keyboard and assistive tools click without a count and without a pointer.
        const pointer = detail !== 0 || own !== undefined;
        refused.current = pointer ? bad || performance.now() < ready.current : held.current;
        held.current = false;
        if (own !== undefined && id !== undefined) all.delete(id);
        else for (const [other, { up }] of all) if (pointer && up) all.delete(other);
      },
    },
  };
}
