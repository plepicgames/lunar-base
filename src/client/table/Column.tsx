// The table as one scrolling column in a small window, as a browser zoom of 200 % or 400 % leaves it
// (architecture, Behaviour). The decision stays at the top while the page scrolls, and says where
// its answers are.

import { useLayoutEffect } from "react";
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
  useLayoutEffect(() => {
    const bar = table.current?.firstElementChild;
    if (!column || !(bar instanceof HTMLElement) || typeof ResizeObserver === "undefined") return;
    const page = document.documentElement;
    // The table does not begin where the lobby was scrolled to.
    window.scrollTo(0, 0);
    const observer = new ResizeObserver(() => {
      page.style.scrollPaddingTop = `${String(bar.offsetHeight + CLEAR)}px`;
    });
    observer.observe(bar);
    return () => {
      observer.disconnect();
      page.style.scrollPaddingTop = "";
    };
  }, [column, table]);
  return column;
}

/** Brings the Base into view, after a press far below it put another one there. */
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

/** A button that goes to the first answer on the table. It answers nothing. */
export function GoToAnswers({ kind, table }: { readonly kind: string; readonly table: Root }) {
  const [name, ...found] = ofKind(PLACES, kind) ?? [];
  if (name === undefined) return null;
  return (
    <button
      type="button"
      className={styles.go}
      onClick={() => {
        const answer = found
          .map((selector) => table.current?.querySelector<HTMLElement>(selector))
          .find((element) => element != null);
        answer?.focus({ preventScroll: true });
        // The name of a player lies above the answer in the same panel.
        const panel = answer?.closest("[data-answers]");
        (panel ?? answer)?.scrollIntoView({ block: panel == null ? "center" : "start" });
      }}
    >
      Go to {name} <span aria-hidden="true">↓</span>
    </button>
  );
}
