// The body of a decision's sheet (architecture, Phone table, Decisions): one
// button for each option, named by the engine's label with players by name.
// A main action lists its boxes under the name of their card. It answers any
// kind, a new one included, so no decision can be unplayable. Choices,
// targets and Flips get bodies of their own later (plan, P5).

import type { GameView } from "../../protocol/messages.ts";
import { CommitButton } from "./CommitButton.tsx";
import { optionGroups, type Asked } from "./decision-model.ts";
import styles from "./Sheet.module.css";

interface DecisionSheetProps {
  readonly view: GameView;
  readonly asked: Asked | null;
  readonly onSent: () => void;
}

export function DecisionBody({ view, asked, onSent }: DecisionSheetProps) {
  if (asked === null) return <p className={styles.hint}>Nothing is asked of you now.</p>;
  const groups = optionGroups(view, asked);
  return (
    <>
      {asked.kind === "main_action" && (
        <p className={styles.hint}>Or tap a glowing card on your Base to read it first.</p>
      )}
      {groups.map(({ title, choices }, at) => (
        <section
          // Two Modules of one name are two groups of the same title.
          key={at}
          className={styles.options}
          aria-label={title ?? "Options"}
        >
          {title !== null && <h3>{title}</h3>}
          {choices.map((choice) => (
            <CommitButton
              key={`${choice.decision}:${choice.option}`}
              className={styles.option}
              choice={choice}
              onSent={onSent}
            >
              {choice.label}
            </CommitButton>
          ))}
        </section>
      ))}
    </>
  );
}
