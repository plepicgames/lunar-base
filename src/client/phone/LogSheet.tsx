// The Log sheet (architecture, Phone table, Log): the newest 200 sentences,
// oldest first, under a heading for each turn. A sentence that names cards is
// one button as wide as the sheet, and opens the reader on the card whose name
// was tapped, or on its first; a swipe turns through the others it names. The
// sheet opens at the divider before what happened since your last choice.

import type { GameView } from "../../protocol/messages.ts";
import type { LogEvent } from "../table/Log.tsx";
import { withNames } from "../words/decisions.ts";
import { cardsOf, sentenceParts, SINCE_CHOICE, turnHeading } from "../words/log.ts";
import type { SheetParts } from "./Sheet.tsx";
import type { Group } from "./ui.ts";
import styles from "./More.module.css";

/** As many as the server keeps for a player who comes back. */
const KEPT = 200;

interface LogProps {
  readonly view: GameView;
  readonly lines: readonly string[];
  /** The events themselves, in the same order. */
  readonly events: readonly LogEvent[];
  /** The place in `lines` of the first event after your last choice, or null. */
  readonly sinceChoice: number | null;
  readonly onRead: (group: Group) => (instance: string) => void;
}

interface LineProps extends Pick<LogProps, "view" | "onRead"> {
  readonly text: string;
  readonly event: LogEvent | undefined;
}

function Line({ view, text, event, onRead }: LineProps) {
  const cards = cardsOf(event);
  if (cards.length === 0) return <p>{withNames(text, view.players)}</p>;
  const open = onRead({ kind: "named", from: "Log", cards });
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(event) => {
        const named = (event.target as Element).closest<HTMLElement>("[data-named]");
        open(named?.dataset["named"] ?? cards[0].instance);
      }}
    >
      {sentenceParts(text, cards, view.players).map((part, at) =>
        typeof part === "string" ? (
          part
        ) : (
          // A sentence may name one card twice.
          <span key={at} data-named={part.card.instance}>
            {part.name}
          </span>
        ),
      )}
    </button>
  );
}

function LogBody({ view, lines, events, sinceChoice, onRead }: LogProps) {
  if (lines.length === 0) return <p className={styles.version}>Nothing has happened yet.</p>;
  const first = Math.max(0, lines.length - KEPT);
  // After a choice older than every line here, all of them are since then.
  const since = sinceChoice === null ? null : Math.max(first, sinceChoice);
  return (
    <ol className={styles.log} aria-label="Log">
      {lines.slice(first).map((line, step) => {
        const at = first + step;
        const event = events[at];
        const heading =
          event?.type === "turn_started" ? turnHeading(event, view.players, view.you) : null;
        return (
          <li key={at}>
            {at === since && (
              <div className={styles.since} data-sheet-start="">
                {SINCE_CHOICE}
              </div>
            )}
            {heading !== null ? (
              <h3>{heading}</h3>
            ) : (
              <Line view={view} text={line} event={event} onRead={onRead} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function logParts(props: LogProps): SheetParts {
  return { title: "Log", body: <LogBody {...props} />, fromEnd: true };
}
