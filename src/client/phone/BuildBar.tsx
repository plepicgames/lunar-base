// The Build bar of the phone table (architecture, Phone table, Build). While a
// Module is being placed it takes the room of the prompt and the hand, so the
// stage keeps its size. It says what to do next, and for the place chosen the
// price, the Orbs it forms and which turn of how many is shown. Back steps
// back, Turn shows the next placement of that place, and Confirm Build sends
// the engine's option for exactly that placement; nothing else in the bar
// sends. "Other options…" opens the list of every option, Do not Build first. It
// reads the selection of `useBuild`, which the desktop shares; only Confirm Build is a `CommitButton`.

import { useContext } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { Build } from "../table/build/Build.tsx";
import { cardIdOf } from "../table/card-options.ts";
import { CommitButton } from "./CommitButton.tsx";
import { PhoneCard } from "./PhoneCard.tsx";
import { ArmContext, COVER_ARM_MS } from "./commit.ts";
import { usePress } from "./press.ts";
import styles from "./phone.module.css";

interface BuildBarProps {
  readonly view: GameView;
  readonly build: Build;
  /** The places reach past the stage: the player drags the Base to see them all. */
  readonly overflow: boolean;
  /** Another player's Base is on the stage: the place chosen is out of view, so nothing sends. */
  readonly away: boolean;
  /** Opens the reader on the Module. */
  readonly onRead: (instance: string) => void;
  /** Opens the decision's sheet: every option as a labelled button. */
  readonly onList: () => void;
}

function credits(price: number): string {
  return `${String(price)} ${price === 1 ? "Credit" : "Credits"}`;
}

/** The Orbs in one short part: "forms yellow, red and blue Orbs", "forms 2 red Orbs". */
function formed(orbs: readonly string[]): string {
  if (orbs.length === 0) return "forms no Orb";
  if (orbs.length === 1) return `forms a ${orbs[0]} Orb`;
  const colours = [...new Set(orbs)];
  const names = colours.map((colour) => {
    const count = orbs.filter((orb) => orb === colour).length;
    return colours.length < orbs.length ? `${String(count)} ${colour}` : colour;
  });
  const last = names.pop() ?? "";
  return `forms ${names.length === 0 ? last : `${names.join(", ")} and ${last}`} Orbs`;
}

export function BuildBar({ view, build, overflow, away, onRead, onList }: BuildBarProps) {
  const { pending, selection, name } = build;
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
  let title: string;
  let parts: readonly string[];
  if (option === null) {
    title = `${name}: tap a place`;
    const count = `${String(cells.length)} ${cells.length === 1 ? "place" : "places"}`;
    parts = overflow ? [count, "drag the Base to see them all"] : [`${count} on your Base`];
  } else {
    title = away ? `${name}: return to your Base` : `${name} here?`;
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
          <strong>{title}</strong>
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
          Other options…
        </button>
      </div>
    </section>
  );
}
