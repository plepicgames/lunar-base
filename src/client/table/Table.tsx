import { useMusic } from "../moments/music.ts";
import { useEffect, useMemo, useState } from "react";
import type { GameState } from "../connection.ts";
import type { ErrorMessage, GameView } from "../../protocol/messages.ts";
import { endOf, useFocusOnGoingOn } from "../going-on.ts";
import { ResultDialog } from "../screens/Result.tsx";
import { PhoneTable } from "../phone/PhoneTable.tsx";
import { useShell } from "../phone/shell.ts";
import {
  choiceRefusal,
  useContinuing,
  useSending,
  type Continuing,
  type Leaving,
  type Send,
  type Sending,
} from "../sending.ts";
import { useSinceChoice } from "../since-choice.ts";
import { distinctNames } from "../words/decisions.ts";
import { ONE_MORE } from "../words/round.ts";
import { useDeskChoice } from "./desk-choice.ts";
import { StationsContext, useStations } from "./flip/selection.ts";
import { PictureTable } from "./PictureTable.tsx";
import { PlainTable } from "./PlainTable.tsx";
import { Help } from "./Help.tsx";
import { Leave } from "./Leave.tsx";
import styles from "./Leave.module.css";

interface TableProps {
  readonly game: GameState;
  readonly onDecide: Send<[decision: string, option: string]>;
  /** Asks for one more turn each after the victory on `turn`. */
  readonly onContinue?: Send<[turn: number]>;
  readonly leaving: Leaving;
  /** The connection is down: what was sent on it may be lost. */
  readonly interrupted?: boolean;
  /** The server's latest refusal, of whatever it was. */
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

/** What a restored history brings as news: nothing moves and no moment is shown. */
const NO_NEWS: GameState["events"] = [];

interface DesktopTableProps extends Pick<TableProps, "game"> {
  readonly view: GameView;
  /** What happened since the last update. */
  readonly news: GameState["events"];
  readonly sending: Sending;
  readonly sinceChoice: number | null;
  readonly leaving: Leaving;
  readonly continuing: Continuing | null;
  readonly plain: boolean;
}

/** The picture table or the plain one, with the result, Leave game and Help beside it. */
function DesktopTable(props: DesktopTableProps) {
  const { game, view, news, sending, sinceChoice, leaving, continuing, plain } = props;
  /** The end whose result you closed. The next one opens its own. */
  const [closed, setClosed] = useState<string | null>(null);
  const Chosen = plain ? PlainTable : PictureTable;
  const history = game.history ?? game.events;
  const end = endOf(view);
  const ended = end !== null;
  const { decide, guard } = useDeskChoice(sending, ended);
  useFocusOnGoingOn(ended);
  return (
    // Every control that sends lies in it, dialogs too. It has no box of its own.
    <div style={{ display: "contents" }} {...guard}>
      <Chosen
        view={view}
        log={game.log}
        history={history}
        events={news}
        sinceChoice={sinceChoice}
        dropped={game.dropped}
        onDecide={decide}
      />
      {ended ? (
        closed !== end ? (
          <ResultDialog
            key={end}
            view={view}
            history={history}
            leaving={leaving}
            continuing={continuing}
            onClose={() => {
              setClosed(end);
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
                setClosed(null);
              }}
            >
              Show result
            </button>
            {continuing !== null && (
              <button type="button" disabled={continuing.disabled} onClick={continuing.goOn}>
                {ONE_MORE}
              </button>
            )}
            <button type="button" disabled={leaving.disabled} onClick={leaving.leave}>
              Back to lobby
            </button>
          </nav>
        )
      ) : (
        view.you !== null && <Leave leaving={leaving} below={!plain} />
      )}
      <Help view={view} />
    </div>
  );
}

/** Another game starts afresh, with no sheet open: its decisions may have the ids of the last. */
export function Table(props: TableProps) {
  return <GameTable key={props.game.game} {...props} />;
}

/**
 * The picture table, the phone table on a phone (`useShell`), or the plain
 * table at `?plain=1`. Once the game has a
 * result the table stays drawn and the result opens over it as a dialog. When
 * the player closes the dialog they can look at the final table, open the
 * result again, ask for one more turn each after a victory, or go back to the
 * lobby. The phone table has the result, Leave game and Help in sheets of its own.
 */
function GameTable(props: TableProps) {
  const { game, onDecide, onContinue = () => false, leaving, interrupted = false } = props;
  const refusal = choiceRefusal(props.refusal ?? null);
  const plain = new URLSearchParams(window.location.search).get("plain") === "1";
  const phone = useShell() === "phone" && !plain;
  // Every table and its result show two players of one name apart.
  const view = useMemo(() => distinctNames(game.view), [game.view]);
  const continuing = useContinuing(view, onContinue, interrupted, props.refusal ?? null);
  const once = useSending(view, onDecide, interrupted, refusal);
  const { sending, sinceChoice } = useSinceChoice(game, once, refusal);
  // Not while the connection is down: nothing can be answered then.
  useTitle(!phone && !interrupted && sending.decision !== null);
  const stations = useStations(sending.decision);
  // On both tables, for as long as one is open.
  useMusic();
  const news = game.restored === true ? NO_NEWS : game.events;
  return (
    <StationsContext value={stations}>
      {phone ? (
        <PhoneTable
          game={game.game}
          view={view}
          log={game.log}
          history={game.history ?? game.events}
          news={news}
          sending={sending}
          sinceChoice={sinceChoice}
          dropped={game.dropped ?? 0}
          leaving={leaving}
          continuing={continuing}
        />
      ) : (
        <DesktopTable
          game={game}
          view={view}
          news={news}
          sending={sending}
          sinceChoice={sinceChoice}
          leaving={leaving}
          continuing={continuing}
          plain={plain}
        />
      )}
    </StationsContext>
  );
}
