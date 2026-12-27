// The prompt (architecture, Phone table): a strip of fixed height between the
// stage and the hand. Your decision: a cyan edge, what to do and how, and at
// most two buttons: the options that name no card, which send, or one button
// that opens the decision's sheet or Supply. Another player's decision: who
// decides and the newest log sentence, and a tap opens the Log. After the game:
// who won, the result again, one more turn each after a victory (the strip is higher then), and the
// way back to the lobby. It pulses when a decision arrives that the table did not open by itself.

import type { GameView } from "../../protocol/messages.ts";
import { BUILD } from "../table/build/Build.tsx";
import { CommitButton } from "./CommitButton.tsx";
import type { DecisionModel, Opens } from "./decision-model.ts";
import { headline } from "../words/result.ts";
import { withNames } from "../words/decisions.ts";
import type { Continuing, Leaving } from "../sending.ts";
import { ContinueButton, GuardedButton } from "./GuardedButton.tsx";
import styles from "./phone.module.css";

interface PromptProps {
  readonly view: GameView;
  readonly log: readonly string[];
  readonly model: DecisionModel;
  /** The id of the decision the prompt pulses for, or null. */
  readonly pulse: string | null;
  /** The Base to look at first, when the one in view holds nothing that answers. */
  readonly goTo: {
    readonly name: string;
    /** Every player whose Base holds one: "Cy’s or Dee’s Base". */
    readonly bases: string;
    readonly onPress: () => void;
  } | null;
  readonly onOpen: (what: Opens | "log" | "result") => void;
  readonly leaving: Leaving;
  readonly continuing: Continuing | null;
}

/** The kinds answered from cards on the table: their list of options is only the other way. */
const LISTED: ReadonlySet<string> = new Set([BUILD, "steal_module"]);

export function Prompt(props: PromptProps) {
  const { view, log, model, pulse, goTo, onOpen, leaving, continuing } = props;
  const yours = model.asked !== null;
  const hint = goTo === null ? model.hint : `Look on ${goTo.bases}`;
  const listed = model.asked !== null && LISTED.has(model.asked.kind);
  const last = log.at(-1);
  const { result } = view;
  let under = last === undefined ? null : `Last: ${withNames(last, view.players)}`;
  if (result !== null) under = headline(view, result);
  else if (hint !== null) under = hint;
  const text = (
    <>
      <span className={styles.promptLine}>{model.line}</span>
      {under !== null && <span className={styles.promptLast}>{under}</span>}
    </>
  );
  return (
    <section
      key={pulse ?? "still"}
      className={styles.prompt}
      aria-label={yours ? "Your decision" : "Decision"}
      aria-live="polite"
      data-decision=""
      data-yours={yours ? "" : undefined}
      data-pulse={pulse ?? undefined}
    >
      {yours || result !== null ? (
        <p className={styles.promptText}>{text}</p>
      ) : (
        // It is drawn new when the prompt stops being yours, under a finger that may tap a button of
        // it twice. On a phone on its side the Close of a sheet or the reader lies over it too.
        <GuardedButton
          className={styles.promptText}
          does="log"
          opens
          disabled={false}
          onPress={() => {
            onOpen("log");
          }}
        >
          {text}
        </GuardedButton>
      )}
      {result !== null && (
        <div className={styles.promptButtons} data-three={continuing === null ? undefined : ""}>
          <button
            type="button"
            className={styles.promptOpen}
            data-quiet=""
            aria-haspopup="dialog"
            onClick={() => {
              onOpen("result");
            }}
          >
            Show result
          </button>
          <ContinueButton className={styles.promptOpen} continuing={continuing} />
          <GuardedButton
            className={styles.promptOpen}
            disabled={leaving.disabled}
            onPress={leaving.leave}
          >
            Back to lobby
          </GuardedButton>
        </div>
      )}
      {(model.loose.length > 0 || model.opens !== null) && (
        <div className={styles.promptButtons}>
          {model.loose.map((choice) => (
            <CommitButton
              key={`${choice.decision}:${choice.option}`}
              className={styles.promptSend}
              choice={choice}
            >
              {choice.label}
            </CommitButton>
          ))}
          {goTo !== null && (
            <button type="button" className={styles.promptOpen} onClick={goTo.onPress}>
              Go to {goTo.name}
            </button>
          )}
          {goTo === null && model.opens !== null && (
            <button
              type="button"
              className={styles.promptOpen}
              data-quiet={listed ? "" : undefined}
              aria-haspopup="dialog"
              onClick={() => {
                if (model.opens !== null) onOpen(model.opens);
              }}
            >
              {model.opens === "supply" ? "Open Supply" : listed ? "List…" : "Choose…"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
