import { useState } from "react";
import type { GameState } from "../connection.ts";
import { ZoomHost } from "../cards/ZoomHost.tsx";
import { ResultDialog } from "../screens/Result.tsx";
import { gameReport } from "../report.ts";
import { isPhone, useViewportClass } from "../viewport.ts";
import { PictureTable } from "./PictureTable.tsx";
import { PlainTable } from "./PlainTable.tsx";
import { useHelp } from "./Help.tsx";
import { useLeave } from "./Leave.tsx";
import { Menu } from "./Menu.tsx";
import styles from "./Table.module.css";

interface TableProps {
  readonly game: GameState;
  readonly onDecide: (decision: string, option: string) => void;
  readonly onLeave: () => void;
  /** The connection is down and the screen locked. Leave game may be confirmed again after it. */
  readonly interrupted?: boolean;
}

/**
 * The picture table, or the plain table at `?plain=1`. Once the game has a
 * result the table stays drawn and the result opens over it as a dialog. When
 * the player closes the dialog they can look at the final table, open the
 * result again, or go back to the lobby. The phone table has the buttons in its
 * Menu; their dialogs stay out here, because a pane out of view hides all in it.
 * Back to lobby is in its decision bar too, which is in view on every pane.
 */
export function Table({ game, onDecide, onLeave, interrupted = false }: TableProps) {
  const [showResult, setShowResult] = useState(true);
  const plain = new URLSearchParams(window.location.search).get("plain") === "1";
  const phone = isPhone(useViewportClass()) && !plain;
  const help = useHelp(interrupted);
  const leave = useLeave({ onLeave, interrupted });
  const history = game.history ?? game.events;
  const ended = game.view.result !== null;
  const playing = !ended && game.view.you !== null;
  const below = plain ? "" : styles.below;
  // Of another player it has no id, and no card answers it.
  const { pending } = game.view;
  const decision = pending !== null && "id" in pending ? pending.id : undefined;
  const table = { view: game.view, log: game.log, history, onDecide };

  const gameOver = ended && !showResult && (
    <>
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
    </>
  );
  const leaveButton = playing && (
    <button
      type="button"
      className={phone ? undefined : `${styles.leaveButton} ${below}`}
      disabled={leave.sent}
      onClick={leave.ask}
    >
      Leave game
    </button>
  );
  const helpButton = (
    <button type="button" className={phone ? undefined : styles.helpButton} onClick={help.open}>
      Help
    </button>
  );
  return (
    <ZoomHost locked={interrupted} decision={decision}>
      {plain ? (
        <PlainTable {...table} />
      ) : (
        <PictureTable
          {...table}
          events={game.events}
          onLobby={ended && !showResult ? onLeave : undefined}
          menu={
            <Menu report={gameReport(game)}>
              {gameOver}
              {leaveButton}
              {helpButton}
            </Menu>
          }
        />
      )}
      {ended && showResult && (
        <ResultDialog
          view={game.view}
          history={history}
          onBack={onLeave}
          onClose={() => {
            setShowResult(false);
          }}
        />
      )}
      {!phone && (
        <>
          {gameOver && (
            <nav className={`${styles.explore} ${below}`} aria-label="Game over" data-explore="">
              {gameOver}
            </nav>
          )}
          {leaveButton}
          {helpButton}
        </>
      )}
      {playing && leave.dialog}
      {help.dialog}
    </ZoomHost>
  );
}
