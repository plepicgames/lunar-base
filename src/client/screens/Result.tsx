import { useId, useRef } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { Card } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { holdHover } from "../cards/still-pointer.ts";
import type { Leaving } from "../sending.ts";
import { useArming } from "../table/desk-choice.ts";
import { assetUrl } from "../base.ts";
import styles from "./Result.module.css";

type History = GameState["events"];

interface ResultProps {
  readonly view: GameView;
  readonly leaving: Leaving;
  readonly history?: History;
  /** Closes the result so the player can look at the final table. */
  readonly onExplore?: () => void;
  /** An id for the headline, which describes the dialog. */
  readonly headlineId?: string;
}

function names(view: GameView, seats: readonly number[]): string {
  const list = seats.map(
    (seat) =>
      view.players.find((player) => player.seat === seat)?.name ?? `Seat ${String(seat + 1)}`,
  );
  return list.length > 1
    ? `${list.slice(0, -1).join(", ")} and ${list.at(-1) ?? ""}`
    : (list[0] ?? "");
}

/** Who won, or why the game was stopped. */
export function headline(view: GameView, result: NonNullable<GameView["result"]>): string {
  switch (result.reason) {
    case "victory":
      return result.winners.length > 1
        ? `${names(view, result.winners)} share the victory`
        : `${names(view, result.winners)} wins`;
    case "step_limit":
      return "The game was stopped: it ran past its step limit. Nobody won.";
    case "turn_limit":
      return "The game was stopped: it ran past its turn limit. Nobody won.";
    case "engine_error":
      return "The game was stopped by an error. Nobody won.";
  }
}

type Player = GameView["players"][number];

/** The three public conditions, each with its badge. */
const CONDITIONS = [
  ["credits", "Credits", "credits"],
  ["colonists", "Colonists", "colonists"],
  ["achievements", "Achievements", "scientific-achievement"],
] as const;

/** How many Influences in the hand meet the fourth condition (R11.1). */
const INFLUENCES_TO_WIN = 4;

/** The Influences that a player showed at the end: only the event of the end names them. */
function revealOf(history: History) {
  const reveal = history.findLast((event) => event.type === "influences_revealed");
  return reveal?.type === "influences_revealed" ? reveal : null;
}

/** One condition: its badge, the number against the target, and whether it is met. */
function Condition({
  label,
  badge,
  value,
  target,
}: {
  readonly label: string;
  readonly badge: string;
  readonly value: number;
  readonly target: number;
}) {
  const met = value >= target;
  return (
    <span
      className={styles.condition}
      role="img"
      aria-label={`${label} ${String(value)} of ${String(target)}, ${met ? "met" : "not met"}`}
      data-met={met ? "" : undefined}
    >
      <img src={assetUrl(`brand/badges/${badge}.webp`)} alt="" />
      {label} {value}/{target}
      {met && " ✓"}
    </span>
  );
}

/** One player in one row, or in two lines of a narrow window. */
function Row({
  view,
  player,
  influences,
}: {
  readonly view: GameView;
  readonly player: Player;
  /** How many Influences this player revealed, or null when nobody may know the number. */
  readonly influences: number | null;
}) {
  const { result, targets } = view;
  const won = result?.winners.includes(player.seat) === true;
  return (
    <li className={styles.player} data-won={won ? "" : undefined}>
      <span className={styles.who}>
        <b>{player.name}</b>
        {won && <span className={styles.winner}>Winner</span>}
      </span>
      <span className={styles.score}>score {result?.scores[player.seat] ?? 0}</span>
      {CONDITIONS.map(([counter, label, badge]) => (
        <Condition
          key={counter}
          label={label}
          badge={badge}
          value={counter === "achievements" ? player.achievements.length : player[counter]}
          target={targets[counter]}
        />
      ))}
      {influences !== null && (
        <Condition
          label="Influences"
          badge="influence"
          value={influences}
          target={INFLUENCES_TO_WIN}
        />
      )}
    </li>
  );
}

/** The cards of the Influences that a winner showed. */
function Revealed({ view, history }: { readonly view: GameView; readonly history: History }) {
  const titleId = useId();
  const reveal = revealOf(history);
  if (reveal === null) return null;
  if (view.result?.winners.includes(reveal.seat) !== true) return null;
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId}>{names(view, [reveal.seat])}'s Influences</h3>
      <div className={styles.revealed}>
        {reveal.cards.map((card) => (
          <Card key={card.instance} cardId={card.cardId} width={85} />
        ))}
      </div>
    </section>
  );
}

/** Who won stays above and the ways on stay below; only what is between them scrolls. */
export function Result({ view, history = [], leaving, onExplore, headlineId }: ResultProps) {
  const { result } = view;
  if (result === null) return null;
  const won = ({ seat }: Player) => Number(result.winners.includes(seat));
  // The sort keeps the seat order among the winners and among the others.
  const rows = [...view.players].sort((a, b) => won(b) - won(a));
  const reveal = revealOf(history);
  return (
    <section className={styles.result} aria-label="Result">
      <header>
        <p className={styles.eyebrow}>Game result</p>
        <h2 id={headlineId}>{headline(view, result)}</h2>
      </header>
      {/* It takes the focus, so that the keys scroll it. */}
      <div className={styles.body} role="group" aria-label="Standings" tabIndex={0}>
        <ul
          className={styles.players}
          aria-label="Players"
          data-influences={reveal === null ? undefined : ""}
        >
          {rows.map((player) => (
            <Row
              key={player.seat}
              view={view}
              player={player}
              influences={reveal?.seat === player.seat ? reveal.cards.length : null}
            />
          ))}
        </ul>
        <Revealed view={view} history={history} />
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
