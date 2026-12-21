// The More sheet (architecture, Phone table, More): everyone's counters in
// full, the Influences in this game, and at its foot, always in one place, the
// rulebook help, the two report links and Leave game. Nothing here sends a
// choice.

import { useState } from "react";
import { createPortal } from "react-dom";
import source from "../../../docs/design/cards.json" with { type: "json" };
import type { GameView } from "../../protocol/messages.ts";
import { BUILD, reportUrl } from "../report.ts";
import { HelpDialog } from "../table/Help.tsx";
import { LeaveButton, LeaveDialog, type Leaving } from "./LeaveButton.tsx";
import { useOwnBox } from "./press.ts";
import type { SheetParts } from "./Sheet.tsx";
import { Standings, Targets } from "./Standings.tsx";
import type { Group, GroupCard } from "./ui.ts";
import styles from "./More.module.css";

/** The view names the Influences in the game; the reader needs their cards. */
const INFLUENCES: ReadonlyMap<string, string> = new Map(
  source.cards
    .filter(({ type }) => type === "influence")
    .map((card): [string, string] => [card.name, card.id]),
);

interface MoreProps {
  readonly view: GameView;
  /** The public id of the game, for the report links. */
  readonly game: string;
  readonly leaving: Leaving;
  readonly onRead: (group: Group) => (instance: string) => void;
}

function MoreBody({ view, onRead }: Pick<MoreProps, "view" | "onRead">) {
  const cards: readonly GroupCard[] = view.influencesInGame.flatMap((name) => {
    const cardId = INFLUENCES.get(name);
    return cardId === undefined ? [] : [{ instance: name, cardId }];
  });
  const group: Group = { kind: "named", from: "Influences in this game", cards };
  return (
    <>
      <Targets view={view} />
      <Standings view={view} />
      {cards.length > 0 && (
        <section aria-label="Influences in this game" className={styles.influences}>
          <h3>Influences in this game</h3>
          <ul>
            {cards.map(({ instance }) => (
              <li key={instance}>
                <button
                  type="button"
                  onClick={() => {
                    onRead(group)(instance);
                  }}
                >
                  {instance}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className={styles.version}>
        Turn {view.turn.number} · Version {BUILD} · Plepic Games
      </p>
    </>
  );
}

function MoreFoot({ view, game, leaving }: Omit<MoreProps, "onRead">) {
  const [over, setOver] = useState<"help" | "leave" | null>(null);
  const close = () => {
    setOver(null);
  };
  const help = useOwnBox(() => {
    setOver("help");
  });
  const facts = {
    screen: view.result === null ? "table" : "result",
    game,
    turn: view.turn.number,
    build: BUILD,
    userAgent: navigator.userAgent,
  } as const;
  const report = { className: styles.way, target: "_blank", rel: "noopener noreferrer" };
  return (
    <div className={styles.foot}>
      <button type="button" className={styles.way} {...help}>
        Rules help
      </button>
      <a href={reportUrl(facts, "problem")} {...report}>
        Report a problem
      </a>
      <a href={reportUrl(facts, "idea")} {...report}>
        Suggest a change
      </a>
      {/* As on the desktop, a watcher has no seat to leave, and a finished game has Back to lobby. */}
      {view.you !== null && view.result === null && (
        <LeaveButton
          className={`${styles.way} ${styles.leave}`}
          disabled={leaving.disabled}
          onPress={() => {
            setOver("leave");
          }}
        >
          Leave game
        </LeaveButton>
      )}
      {over === "help" && createPortal(<HelpDialog onClose={close} />, document.body)}
      {over === "leave" && <LeaveDialog leaving={leaving} onClose={close} />}
    </div>
  );
}

export function moreParts({ onRead, ...props }: MoreProps): SheetParts {
  return {
    title: "Game",
    body: <MoreBody view={props.view} onRead={onRead} />,
    foot: <MoreFoot {...props} />,
  };
}
