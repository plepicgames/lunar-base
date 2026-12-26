// The table as one scrolling column in a small window, as a browser zoom of 200 % or 400 % leaves it
// (architecture, Behaviour). The decision stays at the top while the page scrolls, and says where
// its answers are.

import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { RefObject } from "react";
import { ofKind } from "../words/decisions.ts";
import { COLUMN, useSize } from "./sizing.ts";
import styles from "./PictureTable.module.css";

type Root = RefObject<HTMLElement | null>;

/** The room between the decision and what the page scrolls to. */
const CLEAR = 8;

/** Whether `table` is one column. Then nothing that takes the focus stops under the decision. */
export function useColumn(table: Root): boolean {
  const column = useSize(COLUMN, false, false);
  const shown = useRef(false);
  useLayoutEffect(() => {
    const first = !shown.current;
    shown.current = true;
    const bar = table.current?.firstElementChild;
    if (!column || !(bar instanceof HTMLElement) || typeof ResizeObserver === "undefined") return;
    const page = document.documentElement;
    const pad = () => {
      page.style.scrollPaddingTop = `${String(bar.offsetHeight + CLEAR)}px`;
    };
    const observer = new ResizeObserver(pad);
    observer.observe(bar);
    // A zoom during the game moves everything: what has the focus comes back into view, once the
    // parts have their new sizes.
    let frame = 0;
    const keep = (frames = 2) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (frames > 0) {
          keep(frames - 1);
          return;
        }
        pad();
        const at = document.activeElement;
        if (at !== document.body) at?.scrollIntoView({ block: "nearest" });
      });
    };
    const onResize = () => {
      keep();
    };
    // The table does not begin where the lobby was scrolled to.
    if (first) window.scrollTo(0, 0);
    else keep();
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      observer.disconnect();
      page.style.scrollPaddingTop = "";
    };
  }, [column, table]);
  return column;
}

/** Brings the Base into view and gives it the focus, after a press put another one there. */
export function showBase(table: Root): void {
  const base = table.current?.querySelector('section[aria-label="Base"]');
  base?.querySelector<HTMLElement>("[data-scale]")?.focus({ preventScroll: true });
  base?.scrollIntoView({ block: "start" });
}

const HAND = ["your hand", 'section[aria-label="Your hand"] [data-decision-option]'] as const;
const SUPPLY = ["Supply", 'section[aria-label="Supply"] [data-decision-option]'] as const;
/** The opponents first: your own answer lies under your counters. */
const PLAYERS = [
  "the players",
  'section[aria-label="Opponents"] [data-answers] button',
  `.${styles.you} > button`,
] as const;

/** Where on the table the answers of a kind are: in words, then what finds the first of them. */
const PLACES: Readonly<Record<string, readonly [name: string, ...found: string[]]>> = {
  agent: HAND,
  discard: HAND,
  build: HAND,
  draft: SUPPLY,
  resell: SUPPLY,
  target: PLAYERS,
  flip: PLAYERS,
  exchange_station: PLAYERS,
  steal_module: ["the Base", 'section[aria-label="Base"] [data-testid="base-card"] button'],
};

interface GoToAnswersProps {
  readonly kind: string;
  readonly table: Root;
  /** Shows the part of the table that has an answer, if another is there. */
  readonly onGo: () => void;
}

/** A button that goes to the first answer on the table. It answers nothing. */
export function GoToAnswers({ kind, table, onGo }: GoToAnswersProps) {
  const [name, ...found] = ofKind(PLACES, kind) ?? [];
  if (name === undefined) return null;
  return (
    <button
      type="button"
      className={styles.go}
      onClick={() => {
        flushSync(onGo);
        const answer = found
          .map((selector) => table.current?.querySelector<HTMLElement>(selector))
          .find((element) => element != null);
        answer?.focus({ preventScroll: true });
        // The name of a player lies above the answer in the same panel.
        const panel = answer?.closest("[data-answers]");
        (panel ?? answer)?.scrollIntoView({ block: panel == null ? "center" : "start" });
        // In the lowest windows a panel is higher than what the decision leaves: the answer counts.
        answer?.scrollIntoView({ block: "nearest" });
      }}
    >
      Go to {name} <span aria-hidden="true">↓</span>
    </button>
  );
}
