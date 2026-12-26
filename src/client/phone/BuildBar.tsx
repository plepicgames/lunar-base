// The Build bar of the phone table (architecture, Phone table, Build). While a
// Module is being placed it takes the room of the prompt and the hand, so the
// stage keeps its size. It says what to do next, and for the place chosen the
// price, the Orbs it forms and which turn of how many is shown. Back steps
// back, Turn shows the next placement of that place, and Confirm Build sends
// the engine's option for exactly that placement; nothing else in the bar
// sends. "List…" opens the list of every option, Do not Build first. It
// reads the selection of `useBuild`, which the desktop shares; only Confirm Build is a `CommitButton`.

import { useContext } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { Build } from "../table/build/Build.tsx";
import { cardIdOf } from "../table/card-options.ts";
import { credits, formed } from "../words/build.ts";
import { CommitButton } from "./CommitButton.tsx";
import { PhoneCard } from "./PhoneCard.tsx";
import { ArmContext, COVER_ARM_MS } from "./commit.ts";
import { usePress } from "./press.ts";
import styles from "./phone.module.css";

interface BuildBarProps {
  readonly view: GameView;
  readonly build: Build;
  /** Some place is out of view: the player drags the Base to see them all. */
  readonly overflow: boolean;
  /** Opens the reader on the Module. */
  readonly onRead: (instance: string) => void;
  /** Opens the decision's sheet: every option as a labelled button. */
  readonly onList: () => void;
}

export function BuildBar({ view, build, overflow, onRead, onList }: BuildBarProps) {
  const { pending, selection, name, away } = build;
  const { module, option, turns, cells } = selection;
  // The bar comes where the reader had "Build this Module": a second tap there must not undo it.
  const back = usePress({
    does: "back",
    disabled: false,
    wait: Math.max(useContext(ArmContext), COVER_ARM_MS),
    onPress: build.back,
  });
  if (module === null || name === null) return null;
  const turn = build.offer?.onPreview;
  // Out of view there is no place to tap or to judge, so nothing turns and nothing sends.
  const does = option === null ? ": tap a place" : " here?";
  const says = away ? ": return to your Base" : does;
  let parts: readonly string[];
  if (option === null) {
    const count = `${String(cells.length)} ${cells.length === 1 ? "place" : "places"}`;
    parts =
      overflow && !away ? [count, "drag the Base to see them all"] : [`${count} on your Base`];
  } else {
    const at = `turn ${String(turns.indexOf(option) + 1)} of ${String(turns.length)}`;
    parts = [`Price ${credits(option.price)}`, formed(option.orbs), at];
  }
  return (
    <section className={styles.buildBar} aria-label="Build">
      <div className={styles.buildHead}>
        <button
          type="button"
          className={styles.buildCard}
          aria-label={`Read ${name}`}
          aria-haspopup="dialog"
          onClick={() => {
            onRead(module);
          }}
        >
          <PhoneCard cardId={cardIdOf(view, module) ?? module} width={44} />
        </button>
        <p role="status" className={styles.buildText}>
          <strong>
            <span className={styles.ellipsis}>{name}</span>
            <span>{says}</span>
          </strong>
          <span>
            {parts.map((part, at) => (
              <span key={part}>{at === parts.length - 1 ? part : `${part} · `}</span>
            ))}
          </span>
        </p>
      </div>
      <div className={styles.buildSteps}>
        <button type="button" className={styles.buildButton} {...back}>
          Back
        </button>
        <button
          type="button"
          className={styles.buildButton}
          disabled={option === null || away || turns.length < 2}
          onClick={turn}
        >
          Turn <span aria-hidden="true">⟳</span>
        </button>
        {option === null || away ? (
          <button type="button" className={styles.buildConfirm} disabled>
            Confirm Build
          </button>
        ) : (
          <CommitButton
            className={styles.buildConfirm}
            choice={{ decision: pending.id, option: option.id, label: option.label }}
          >
            Confirm Build
          </CommitButton>
        )}
      </div>
      <div>
        <button type="button" className={styles.buildList} aria-haspopup="dialog" onClick={onList}>
          List…
        </button>
      </div>
    </section>
  );
}
