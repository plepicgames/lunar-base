// The tab bar of the phone table (decision 0012): one pane at a time, moved by
// the decisions of the game and by the player. The panes themselves stay in the
// document; PictureTable.module.css hides those that are not in view.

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

interface PaneTabsProps {
  readonly pane: Pane;
  /** The panes that hold an option of your decision. */
  readonly marked: ReadonlySet<Pane>;
  /** The ids of the elements each pane shows, separated by spaces. */
  readonly controls: Readonly<Record<Pane, string>>;
  readonly onPane: (pane: Pane) => void;
  /** The tabs are a rail beside the pane, on a phone on its side. */
  readonly rail: boolean;
}

export function PaneTabs({ pane, marked, controls, onPane, rail }: PaneTabsProps) {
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
          aria-selected={each === pane}
          aria-controls={controls[each]}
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
