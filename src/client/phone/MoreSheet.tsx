// The More sheet (architecture, Phone table, More): everyone's counters in
// full, the Influences in this game, and at its foot, always in one place, the
// rulebook help, the two report links and Leave game. Nothing here sends a
// choice.

import { useState } from "react";
import { createPortal } from "react-dom";
import type { GameView } from "../../protocol/messages.ts";
import { influenceId } from "../cards.ts";
import { SettingsButton, SoundButton } from "../moments/Switches.tsx";
import { BUILD, reportUrl } from "../report.ts";
import { HelpDialog } from "../table/Help.tsx";
import type { Leaving } from "../sending.ts";
import { GuardedButton, LeaveDialog } from "./GuardedButton.tsx";
import { useOwnBox } from "./press.ts";
import type { SheetParts } from "./Sheet.tsx";
import { Goal } from "../table/Goal.tsx";
import { Standings } from "./Standings.tsx";
import type { Group, GroupCard } from "./ui.ts";
import styles from "./More.module.css";

interface MoreProps {
  readonly view: GameView;
  /** The public id of the game, for the report links. */
  readonly game: string;
  readonly leaving: Leaving;
  readonly onRead: (group: Group) => (instance: string) => void;
}

function MoreBody({ view, onRead }: Pick<MoreProps, "view" | "onRead">) {
  const cards: readonly GroupCard[] = view.influencesInGame.flatMap((name) => {
    const cardId = influenceId(name);
    return cardId === undefined ? [] : [{ instance: name, cardId }];
  });
  const group: Group = { kind: "named", from: "Influences in this game", cards };
  return (
    <>
      <div className={styles.goal}>
        <Goal view={view} />
      </div>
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
        <GuardedButton
          className={`${styles.way} ${styles.leave}`}
          opens
          disabled={leaving.disabled}
          onPress={() => {
            setOver("leave");
          }}
        >
          Leave game
        </GuardedButton>
      )}
      {over === "help" && createPortal(<HelpDialog view={view} onClose={close} />, document.body)}
      {over === "leave" && <LeaveDialog leaving={leaving} onClose={close} />}
    </div>
  );
}

export function moreParts({ onRead, ...props }: MoreProps): SheetParts {
  return {
    title: "Game",
    // As on the desktop table: the loudspeaker rules all sound, the cogwheel opens the rest.
    tools: (
      <>
        <SoundButton className={styles.tool} />
        <SettingsButton className={styles.tool} panelClassName={styles.settingsPanel} />
      </>
    ),
    body: <MoreBody view={props.view} onRead={onRead} />,
    foot: <MoreFoot {...props} />,
  };
}
