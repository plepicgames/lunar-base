// The Build bar of the phone table (architecture, Phone table, Build). While a
// Module is being placed it takes the room of the prompt and the hand, so the
// stage keeps its size. It says what to do next, and for the place chosen the
// price, the Orbs it forms and which turn of how many is shown. Back steps
// back, Turn shows the next placement of that place, and Confirm Build sends
// the engine's option for exactly that placement. Do not Build and the list
// of every option stay in reach. It reads the selection of `useBuild`, which
// the desktop shares; only its two `CommitButton`s send.

import type { GameView } from "../../protocol/messages.ts";
import type { Build } from "../table/build/Build.tsx";
import { plainOptions } from "../table/build/selection.ts";
import { cardIdOf } from "../table/card-options.ts";
import { CommitButton } from "./CommitButton.tsx";
import { PhoneCard } from "./PhoneCard.tsx";
import styles from "./phone.module.css";

interface BuildBarProps {
  readonly view: GameView;
  readonly build: Build;
  /** The places reach past the stage: the player drags the Base to see them all. */
  readonly overflow: boolean;
  /** Opens the reader on the Module. */
  readonly onRead: (instance: string) => void;
  /** Opens the decision's sheet: every option as a labelled button. */
  readonly onList: () => void;
}

function credits(price: number): string {
  return `${String(price)} ${price === 1 ? "Credit" : "Credits"}`;
}

function formed(orbs: readonly string[]): string {
  return orbs.length === 0
    ? "forms no Orb"
    : `forms ${orbs.map((orb) => `a ${orb} Orb`).join(" and ")}`;
}

export function BuildBar({ view, build, overflow, onRead, onList }: BuildBarProps) {
  const { pending, selection, name } = build;
  const { module, option, turns, cells } = selection;
  if (module === null || name === null) return null;
  const turn = build.offer?.onPreview;
  let title: string;
  let parts: readonly string[];
  if (option === null) {
    title = `${name}: tap a place`;
    const count = `${String(cells.length)} ${cells.length === 1 ? "place" : "places"}`;
    parts = overflow ? [count, "drag the Base to see them all"] : [`${count} on your Base`];
  } else {
    title = `${name} here?`;
    const at = `turn ${String(turns.indexOf(option) + 1)} of ${String(turns.length)}`;
    parts = [`Price ${credits(option.price)}`, formed(option.orbs), at];
  }
  const skips = plainOptions(pending.options);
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
          <strong>{title}</strong>
          <span>
            {parts.map((part, at) => (
              <span key={part}>{at === parts.length - 1 ? part : `${part} · `}</span>
            ))}
          </span>
        </p>
      </div>
      <div className={styles.buildSteps}>
        <button type="button" className={styles.buildButton} onClick={build.back}>
          Back
        </button>
        <button
          type="button"
          className={styles.buildButton}
          disabled={option === null || turns.length < 2}
          onClick={turn}
        >
          Turn <span aria-hidden="true">⟳</span>
        </button>
        {option === null ? (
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
      <div className={styles.buildMore}>
        {skips.map((skip) => (
          <CommitButton
            key={skip.id}
            className={styles.buildSkip}
            choice={{ decision: pending.id, option: skip.id, label: skip.label }}
          >
            {skip.label}
          </CommitButton>
        ))}
        <button type="button" className={styles.buildList} aria-haspopup="dialog" onClick={onList}>
          List…
        </button>
      </div>
    </section>
  );
}
