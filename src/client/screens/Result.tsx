import { useId, useRef } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { Card } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { holdHover } from "../cards/still-pointer.ts";
import type { Leaving } from "../sending.ts";
import { useArming } from "../table/desk-choice.ts";
import { assetUrl } from "../base.ts";
import { heardAtEnd, outcomeOf, type Outcome, type Standing } from "../words/result.ts";
import styles from "./Result.module.css";

interface ResultProps {
  readonly view: GameView;
  readonly leaving: Leaving;
  readonly history?: GameState["events"];
  /** Closes the result so the player can look at the final table. */
  readonly onExplore?: () => void;
  /** An id for the headline, which describes the dialog. */
  readonly headlineId?: string;
}

/** One player in one row, or in two lines of a narrow window. */
function Row({ player, won, score, conditions }: Standing) {
  return (
    <li className={styles.player} data-won={won ? "" : undefined}>
      <span className={styles.who}>
        <b>{player.name}</b>
        {won && <span className={styles.winner}>Winner</span>}
      </span>
      <span className={styles.score}>score {score}</span>
      {conditions.map((condition) => {
        const { counter, label, badge, value, target, met } = condition;
        return (
          <span
            key={counter}
            className={styles.condition}
            role="img"
            aria-label={heardAtEnd(condition)}
            data-met={met ? "" : undefined}
          >
            <img src={assetUrl(`brand/badges/${badge}.webp`)} alt="" />
            {label} {value}/{target}
            {met && " ✓"}
          </span>
        );
      })}
    </li>
  );
}

/** The cards of the Influences that a winner showed. */
function Revealed({ player, cards }: NonNullable<Outcome["revealed"]>) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId}>{player.name}'s Influences</h3>
      <div className={styles.revealed}>
        {cards.map((card) => (
          <Card key={card.instance} cardId={card.cardId} width={85} />
        ))}
      </div>
    </section>
  );
}

/** Who won stays above and the ways on stay below; only what is between them scrolls. */
export function Result({ view, history = [], leaving, onExplore, headlineId }: ResultProps) {
  const outcome = outcomeOf(view, history);
  if (outcome === null) return null;
  const { headline, needed, standings, revealed } = outcome;
  // A row with the Influences that were revealed has a fourth condition.
  const influences = standings.some(({ conditions }) => conditions.length > 3);
  return (
    <section className={styles.result} aria-label="Result">
      <header>
        <p className={styles.eyebrow}>Game result</p>
        <h2 id={headlineId}>{headline}</h2>
        {needed !== null && <p className={styles.needed}>{needed}</p>}
      </header>
      {/* It takes the focus, so that the keys scroll it. */}
      <div className={styles.body} role="group" aria-label="Standings" tabIndex={0}>
        <ul
          className={styles.players}
          aria-label="Players"
          data-influences={influences ? "" : undefined}
        >
          {standings.map((standing) => (
            <Row key={standing.player.seat} {...standing} />
          ))}
        </ul>
        {revealed && <Revealed {...revealed} />}
      </div>
      <footer className={styles.actions}>
        {onExplore && (
          <button className={styles.secondary} type="button" onClick={onExplore}>
            Explore the table
          </button>
        )}
        <button
          className={styles.button}
          type="button"
          disabled={leaving.disabled}
          onClick={leaving.leave}
        >
          Back to lobby
        </button>
      </footer>
    </section>
  );
}

interface ResultDialogProps extends Omit<ResultProps, "onExplore" | "headlineId"> {
  /** Closes the dialog. Escape does the same. */
  readonly onClose: () => void;
}

/** The result as a modal dialog over the final table, which stays drawn behind it. */
export function ResultDialog({ onClose, ...props }: ResultDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const headlineId = useId();
  // The second click of a double click on the last choice must not leave the game.
  const arming = useArming<HTMLDivElement>();
  const close = () => {
    holdHover();
    onClose();
  };
  // It opens on itself, not on a control, so that it is read from who won. On closing, the control
  // that had the focus may be gone with its decision or with this dialog: then Show result has it, unless
  // a dialog that made way for this one, or lay over it, still owes the focus to its own control.
  useModalFocus(ref, {
    onEscape: close,
    initialFocus: "root",
    owedFirst: true,
    fallback: "[data-explore] button",
  });
  return (
    <div className={styles.backdrop} {...arming}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Game result"
        aria-describedby={headlineId}
        tabIndex={-1}
        data-focus-self=""
        className={styles.dialog}
      >
        <Result {...props} headlineId={headlineId} onExplore={close} />
      </div>
    </div>
  );
}
