// The tab bar of the phone table (decision 0012): one pane at a time, moved by
// the decisions of the game and by the player. The panes themselves stay in the
// document; those that are not in view are not drawn.

import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { yourDecision } from "./card-options.ts";
import { PANES, askedPane, type Pane } from "./panes.ts";
import styles from "./Panes.module.css";

const NAMES: Readonly<Record<Pane, string>> = {
  base: "Base",
  supply: "Supply",
  players: "Players",
  log: "Log",
  menu: "Menu",
};

/**
 * The pane in view. Each new decision of yours that points at a pane brings it
 * into view; until the next one the pane is the player's to choose.
 */
export function usePane(view: GameView): readonly [Pane, (pane: Pane) => void] {
  const decision = yourDecision(view)?.id;
  const [pane, setPane] = useState<Pane>("base");
  const [followed, setFollowed] = useState<string>();
  if (decision !== undefined && decision !== followed) {
    setFollowed(decision);
    setPane(askedPane(view) ?? pane);
  }
  return [pane, setPane];
}

/** What a tab and its panel call each other; `id` is the table's. */
const tabId = (id: string, pane: Pane) => `${id}${pane}-tab`;
const panelId = (id: string, pane: Pane) => `${id}${pane}`;

/**
 * The element around the regions of a pane, which has no box of its own. It is
 * the panel of its tab on the phone table; a larger table (no `shown`) has only
 * the regions, in the same elements, so that nothing in them starts again when
 * the window changes.
 */
export function panelProps(id: string, pane: Pane, shown: Pane | undefined) {
  if (shown === undefined) return { className: styles.panel };
  return {
    id: panelId(id, pane),
    role: "tabpanel",
    "aria-labelledby": tabId(id, pane),
    className: styles.panel,
    "data-out-of-view": pane === shown ? undefined : "",
  };
}

interface PaneTabsProps {
  /** The id that the panels have too. */
  readonly id: string;
  readonly pane: Pane;
  /** The panes that hold an option of your decision. */
  readonly marked: ReadonlySet<Pane>;
  readonly onPane: (pane: Pane) => void;
  /** The tabs are a rail beside the pane, on a phone on its side. */
  readonly rail: boolean;
}

export function PaneTabs({ id, pane, marked, onPane, rail }: PaneTabsProps) {
  const tabs = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const last = PANES.length - 1;
    const at = PANES.indexOf(pane);
    const before = at === 0 ? last : at - 1;
    const after = at === last ? 0 : at + 1;
    const to = {
      ArrowLeft: before,
      ArrowRight: after,
      ...(rail ? { ArrowUp: before, ArrowDown: after } : {}),
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    onPane(PANES[to]);
    tabs.current?.querySelectorAll("button")[to]?.focus();
  };
  return (
    <div
      ref={tabs}
      role="tablist"
      aria-label="Parts of the table"
      aria-orientation={rail ? "vertical" : "horizontal"}
      className={styles.tabs}
      onKeyDown={onKeyDown}
    >
      {PANES.map((each) => (
        <button
          key={each}
          type="button"
          role="tab"
          id={tabId(id, each)}
          aria-selected={each === pane}
          aria-controls={panelId(id, each)}
          tabIndex={each === pane ? 0 : -1}
          className={styles.tab}
          onClick={() => {
            onPane(each);
          }}
        >
          {NAMES[each]}
          {marked.has(each) && (
            <>
              {" "}
              <span className={styles.mark}>Pick</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
