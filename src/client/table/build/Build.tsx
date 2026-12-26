// The Build interaction D6 (architecture, Behaviour): pick a Module in your
// hand, pick one of its places on your Base, turn it, confirm. The hand, the
// Base and the bar each draw their part of one selection. Every place, turn,
// price and Orb shown is what an option of the engine says.
// A place is any cell a placement covers; a turn, a placement that covers it.

import { useEffect, useMemo, useRef, useState } from "react";
import type { GameView } from "../../../protocol/messages.ts";
import { cardLabel } from "../../cards/Card.tsx";
import type { CardTag } from "../../cards/Tag.tsx";
import type { Offer } from "../BaseView.tsx";
import { cardIdOf, type Asked } from "../card-options.ts";
import type { HandAction } from "../Hand.tsx";
import { credits, formed } from "../../words/build.ts";
import { decisionTitle } from "../../words/decisions.ts";
import {
  buildSelection,
  placementsOf,
  plainOptions,
  type BuildAction,
  type Selection,
} from "./selection.ts";
import styles from "./Build.module.css";

export const BUILD = "build";
/** The id of the option that ends the Build without one. */
const SKIP = "skip";

export interface Build {
  readonly pending: Asked;
  readonly selection: Selection;
  /** The name of the chosen Module. */
  readonly name: string | null;
  /** The Modules of the hand that can be picked. */
  readonly modules: ReadonlyMap<string, HandAction>;
  /** The places and the preview on your Base, once a Module is picked. */
  readonly offer: Offer | undefined;
  readonly back: () => void;
  /** Another player's Base is on the table: the places and the preview are out of sight. */
  readonly away: boolean;
}

/** Where the focus goes after a step, so the keyboard goes on from there. */
type Focus = readonly [attribute: string, value?: string];

function focusOn([attribute, value]: Focus): void {
  const marked = [...document.querySelectorAll<HTMLElement>(`[${attribute}]`)];
  const found = marked.find(
    (element) => value === undefined || element.getAttribute(attribute) === value,
  );
  const control = found?.matches("button") === true ? found : found?.querySelector("button");
  control?.focus();
}

/** "Build" and the Module's price, which the engine gives every placement of it alike. */
function buildTag(options: Asked["options"], module: string): CardTag {
  const [price, ...others] = new Set(placementsOf(options, module).map((option) => option.price));
  return price === undefined || others.length > 0 ? { verb: "Build" } : { verb: "Build", price };
}

/**
 * The Build decision of this seat as a selection, or null when `pending` is
 * not one. `onPick` is called when a Module is picked. While `away`, another
 * player's Base is on the table and R does not turn the preview nobody sees.
 */
export function useBuild(
  view: GameView,
  pending: Asked | null,
  onPick: () => void,
  away: boolean,
): Build | null {
  const [held, setHeld] = useState<{ decision: string; selection: Selection } | null>(null);
  const focus = useRef<Focus | null>(null);
  const options = pending?.options;
  const decision = pending?.id;
  // A selection belongs to one decision: the next one starts with nothing chosen.
  const selection = useMemo(
    () =>
      options === undefined
        ? null
        : held !== null && held.decision === decision
          ? held.selection
          : buildSelection(options, { type: "open" }),
    [options, decision, held],
  );

  useEffect(() => {
    if (focus.current === null) return;
    focusOn(focus.current);
    focus.current = null;
  });

  const step = (action: BuildAction, then: Focus | null) => {
    if (options === undefined || decision === undefined || selection === null) return;
    focus.current = then;
    setHeld({ decision, selection: buildSelection(options, action, selection) });
  };
  const back = () => {
    if (selection === null) return;
    const { module, cell } = selection;
    if (cell !== null) step({ type: "back" }, ["data-offer-cell", at(cell.x, cell.y)]);
    else if (module !== null) step({ type: "back" }, ["data-instance", module]);
  };
  const turn = () => {
    step({ type: "turn" }, null);
  };

  const chosen = selection?.module ?? null;
  const placed = selection?.cell != null;
  useEffect(() => {
    if (chosen === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Escape belongs to an open dialog first, such as a card's zoom view.
      if (document.querySelector('[role="dialog"]') !== null) return;
      if (event.key === "Escape") {
        event.preventDefault();
        back();
      } else if (placed && !away && event.key.toLowerCase() === "r") {
        event.preventDefault();
        turn();
      }
    };
    // In the capture phase, so the dialog is still there to be seen.
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
    };
  });

  if (pending === null || selection === null) return null;
  const nameOf = (instance: string) => cardLabel(cardIdOf(view, instance) ?? instance);
  const name = chosen === null ? null : nameOf(chosen);
  const modules = new Map(
    selection.modules.map((instance): [string, HandAction] => [
      instance,
      {
        label: `Build ${nameOf(instance)}`,
        tag: buildTag(pending.options, instance),
        pressed: instance === chosen,
        onPress: () => {
          onPick();
          step({ type: "module", card: instance }, ["data-offer-cell"]);
        },
      },
    ]),
  );
  const { cell, option } = selection;
  const offer: Offer | undefined =
    chosen === null || name === null
      ? undefined
      : {
          cells: selection.cells
            .filter((other) => other.x !== cell?.x || other.y !== cell.y)
            .map(({ x, y }) => ({ x, y, label: `Place ${name} at ${at(x, y)}` })),
          preview:
            option === null
              ? null
              : {
                  cardId: cardIdOf(view, chosen) ?? chosen,
                  label: `Turn ${name}`,
                  x: option.x,
                  y: option.y,
                  q: option.q,
                },
          extent: placementsOf(pending.options, chosen),
          onCell: (x, y) => {
            step({ type: "cell", x, y }, ["data-offer-preview"]);
          },
          onPreview: turn,
        };
  return { pending, selection, name, modules, offer, back, away };
}

function at(x: number, y: number): string {
  return `${String(x)},${String(y)}`;
}

interface BuildBarProps {
  readonly build: Build;
  readonly onDecide: (decision: string, option: string) => void;
}

/**
 * The bar of D6: what to do next, or the price, the Orbs and the turn of the
 * preview, then Back, Turn, Confirm and, apart from them, skip. Confirm sends
 * the previewed option, whose whole label is its accessible name. A preview
 * out of sight is neither turned nor confirmed.
 */
export function BuildBar({ build, onDecide }: BuildBarProps) {
  const { pending, selection, name, away } = build;
  const { option, turns } = selection;
  const send = (id: string) => () => {
    onDecide(pending.id, id);
  };
  const lead = (
    <strong data-decision-kind={pending.kind}>{name ?? decisionTitle(pending.kind)}</strong>
  );
  let status;
  if (name === null) {
    // With no Module to pick, the buttons below are all there is.
    status = (
      <>
        {lead}.{selection.modules.length === 0 ? null : " Pick a Module in your hand."}
      </>
    );
  } else if (away) {
    status = <strong>Return to your Base to finish building.</strong>;
  } else if (option === null) {
    status = <>{lead}. Pick a place on your Base.</>;
  } else {
    // The turns are the placements that cover the place, not the quarters of one cell.
    status = (
      <span className={styles.parts}>
        <span>{lead}</span>
        <span>
          <i> · </i>
          <strong>Price {credits(option.price)}</strong>
        </span>
        <span>
          <i> · </i>
          <strong>{formed(option.orbs)}</strong>
        </span>
        <span>
          <i> · </i>
          Turn {turns.indexOf(option) + 1} of {turns.length}
        </span>
      </span>
    );
  }
  const plain = plainOptions(pending.options);
  const others = plain.filter(({ id }) => id !== SKIP);
  const plainButton = ({ id, label }: Asked["options"][number]) => (
    <li key={id} className={id === SKIP ? styles.apart : undefined}>
      <button
        type="button"
        className={id === SKIP ? styles.skip : styles.button}
        onClick={send(id)}
      >
        {label}
      </button>
    </li>
  );
  return (
    <>
      <p role="status">{status}</p>
      <ul className={styles.buttons} data-others={others.length > 0 ? "" : undefined}>
        {name === null ? null : (
          <li>
            <button type="button" className={styles.button} onClick={build.back}>
              Back
            </button>
          </li>
        )}
        {option === null ? null : (
          <>
            <li>
              <button
                type="button"
                className={styles.button}
                aria-keyshortcuts="R"
                title="R turns it too"
                disabled={away || turns.length < 2}
                onClick={build.offer?.onPreview}
              >
                Turn <span aria-hidden="true">⟳</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className={styles.confirm}
                aria-label={`Confirm: ${option.label}`}
                disabled={away}
                onClick={send(option.id)}
              >
                Confirm
              </button>
            </li>
          </>
        )}
        {others.map(plainButton)}
        {plain.filter(({ id }) => id === SKIP).map(plainButton)}
      </ul>
    </>
  );
}
