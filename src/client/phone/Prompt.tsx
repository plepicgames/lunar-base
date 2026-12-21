// The prompt (architecture, Phone table): a strip of fixed height between the
// stage and the hand. Your decision: a cyan edge, what to do and how, and at
// most two buttons: the options that name no card, which send, or one button
// that opens the decision's sheet or Supply. Another player's decision: who
// decides and the newest log sentence. It pulses when a decision arrives that
// the table did not open by itself.

import type { GameView } from "../../protocol/messages.ts";
import { BUILD } from "../table/build/Build.tsx";
import { CommitButton } from "./CommitButton.tsx";
import { withNames, type DecisionModel, type Opens } from "./decision-model.ts";
import styles from "./phone.module.css";

interface PromptProps {
  readonly view: GameView;
  readonly log: readonly string[];
  readonly model: DecisionModel;
  /** The id of the decision the prompt pulses for, or null. */
  readonly pulse: string | null;
  readonly onOpen: (what: Opens) => void;
}

export function Prompt({ view, log, model, pulse, onOpen }: PromptProps) {
  const yours = model.asked !== null;
  const last = log.at(-1);
  return (
    <section
      key={pulse ?? "still"}
      className={styles.prompt}
      aria-label={yours ? "Your decision" : "Decision"}
      aria-live="polite"
      data-yours={yours ? "" : undefined}
      data-pulse={pulse ?? undefined}
    >
      <div className={styles.promptText}>
        <p className={styles.promptLine}>{model.line}</p>
        {model.hint !== null ? (
          <p className={styles.promptLast}>{model.hint}</p>
        ) : (
          last !== undefined && (
            <p className={styles.promptLast}>Last: {withNames(last, view.players)}</p>
          )
        )}
      </div>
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
          {model.opens !== null && (
            <button
              type="button"
              className={styles.promptOpen}
              // A Build is placed from the hand; its list is only the other way.
              data-quiet={model.asked?.kind === BUILD ? "" : undefined}
              aria-haspopup="dialog"
              onClick={() => {
                if (model.opens !== null) onOpen(model.opens);
              }}
            >
              {model.opens === "supply"
                ? "Open Supply"
                : model.asked?.kind === BUILD
                  ? "List…"
                  : "Choose…"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
