import { useEffect, useMemo, useState } from "react";
import type { GameState } from "../connection.ts";
import type { ErrorMessage, GameView } from "../../protocol/messages.ts";
import { ResultDialog } from "../screens/Result.tsx";
import { PhoneTable } from "../phone/PhoneTable.tsx";
import { useShell } from "../phone/shell.ts";
import { distinctNames } from "../words/decisions.ts";
import { yourDecision } from "./card-options.ts";
import { useDeskChoice, type OnDecide } from "./desk-choice.ts";
import { PictureTable } from "./PictureTable.tsx";
import { PlainTable } from "./PlainTable.tsx";
import { Help } from "./Help.tsx";
import { Leave } from "./Leave.tsx";
import styles from "./Leave.module.css";

interface TableProps {
  readonly game: GameState;
  /** Sends a choice. The desktop tables read false as not sent. */
  readonly onDecide: OnDecide;
  readonly onLeave: () => void;
  /** The connection is down. Leave game may be confirmed again after it. */
  readonly interrupted?: boolean;
  /** The server's latest refusal. */
  readonly refusal?: ErrorMessage | null;
}

/** What the browser tab says while the game waits for you, so that another tab may be in front. */
const YOURS = "Your decision · Lunar Base";

function useTitle(yours: boolean): void {
  useEffect(() => {
    if (!yours) return;
    const before = document.title;
    document.title = YOURS;
    return () => {
      document.title = before;
    };
  }, [yours]);
}

/** The picture table or the plain one, with the result, Leave game and Help beside it. */
function DesktopTable({
  game,
  view,
  onDecide,
  onLeave,
  interrupted,
  refusal,
  plain,
}: Required<TableProps> & { readonly view: GameView; readonly plain: boolean }) {
  const [showResult, setShowResult] = useState(true);
  const { decide, guard, sinceChoice } = useDeskChoice(game, onDecide, interrupted, refusal);
  const Chosen = plain ? PlainTable : PictureTable;
  const history = game.history ?? game.events;
  const ended = view.result !== null;
  return (
    // Every control that sends lies in it, dialogs too. It has no box of its own.
    <div style={{ display: "contents" }} {...guard}>
      <Chosen
        view={view}
        log={game.log}
        history={history}
        events={game.events}
        sinceChoice={sinceChoice}
        onDecide={decide}
      />
      {ended ? (
        showResult ? (
          <ResultDialog
            view={view}
            history={history}
            onBack={onLeave}
            onClose={() => {
              setShowResult(false);
            }}
          />
        ) : (
          <nav
            className={`${styles.explore} ${plain ? "" : styles.exploreBelow}`}
            aria-label="Game over"
            data-explore=""
          >
            <button
              type="button"
              onClick={() => {
                setShowResult(true);
              }}
            >
              Show result
            </button>
            <button type="button" onClick={onLeave}>
              Back to lobby
            </button>
          </nav>
        )
      ) : (
        view.you !== null && <Leave onLeave={onLeave} below={!plain} interrupted={interrupted} />
      )}
      <Help view={view} />
    </div>
  );
}

/**
 * The picture table, the phone table on a phone (`useShell`), or the plain
 * table at `?plain=1`. Once the game has a
 * result the table stays drawn and the result opens over it as a dialog. When
 * the player closes the dialog they can look at the final table, open the
 * result again, or go back to the lobby. The phone table has the result, Leave
 * game and Help in sheets of its own.
 */
export function Table({
  game,
  onDecide,
  onLeave,
  interrupted = false,
  refusal = null,
}: TableProps) {
  const plain = new URLSearchParams(window.location.search).get("plain") === "1";
  const phone = useShell() === "phone" && !plain;
  // Every table and its result show two players of one name apart.
  const view = useMemo(() => distinctNames(game.view), [game.view]);
  const ended = view.result !== null;
  // Not while the connection is down: nothing can be answered then.
  useTitle(!phone && !interrupted && !ended && yourDecision(view) !== null);
  if (phone) {
    return (
      <PhoneTable
        // Another game starts with nothing sent, no sheet open and no event seen.
        key={game.game}
        game={game.game}
        view={view}
        log={game.log}
        history={game.history ?? game.events}
        onDecide={onDecide}
        onLeave={onLeave}
        interrupted={interrupted}
        refusal={refusal}
      />
    );
  }
  return (
    <DesktopTable
      // Another game starts with nothing chosen or sent: its decisions may have the same ids.
      key={game.game}
      game={game}
      view={view}
      onDecide={onDecide}
      onLeave={onLeave}
      interrupted={interrupted}
      refusal={refusal}
      plain={plain}
    />
  );
}
