// Decisions that have an interaction of their own (architecture, Behaviour):
// D2 lists the Main Action boxes grouped by card; D3 and D7 are dialogs over
// the table. Every control is named by the engine's label.

import { useEffect, useId, useRef } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardTexts } from "../cards.ts";
import { Card, cardLabel } from "../cards/Card.tsx";
import { ZoomCard } from "../cards/Zoom.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { useForFingers, useViewportClass } from "../viewport.ts";
import { cardIdOf } from "./card-options.ts";
import dialogs from "../styles/dialog.module.css";
import styles from "./Decisions.module.css";

type Pending = NonNullable<GameView["pending"]>;
export type Asked = Extract<Pending, { options: unknown }>;
type Option = Asked["options"][number];

export const MAIN_ACTION = "main_action";
/** D3 "do one" and D7 resolve now or later. */
export const DIALOG_KINDS: ReadonlySet<string> = new Set([
  "choose_one",
  "defer",
  "defence",
  "order",
]);

interface Props {
  readonly view: GameView;
  readonly pending: Asked;
  readonly onDecide: (decision: string, option: string) => void;
  readonly agentCardId?: string;
}

function cardOf(option: Option): string | null {
  return typeof option.card === "string" ? option.card : null;
}

/** The instances of the cards that D2 offers a box of: the Base highlights them. */
export function boxCards(pending: Asked): ReadonlySet<string> {
  const cards = pending.options.map(cardOf).filter((card): card is string => card !== null);
  return new Set(cards);
}

/**
 * D2: one group per card, in the order the engine lists them. With a mouse it has the card's image.
 * For a finger it has none: a card that a tap does not open, in the place of a button. A
 * phone on its side has no width for the name of the card in every button: it
 * stands once before them, and stays in what each button is called.
 */
export function MainActionBoxes({ view, pending, onDecide }: Props) {
  const short = useViewportClass() === "short";
  const fingers = useForFingers();
  const groups = new Map<string | null, Option[]>();
  for (const option of pending.options) {
    const key = cardOf(option);
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return (
    <ul className={styles.groups}>
      {[...groups].map(([instance, options]) => {
        const cardId = instance === null ? null : cardIdOf(view, instance);
        const prefix = cardId === null ? "" : `${cardLabel(cardId)}: `;
        const once = short && options.every(({ label }) => label.startsWith(prefix));
        const buttons = options.map((option) => (
          <li key={option.id}>
            <button
              type="button"
              className={styles.option}
              aria-label={once ? option.label : undefined}
              onClick={() => {
                onDecide(pending.id, option.id);
              }}
            >
              {once ? option.label.slice(prefix.length) : option.label}
            </button>
          </li>
        ));
        return (
          <li key={instance ?? "none"}>
            {cardId === null ? (
              <ul className={styles.boxes}>{buttons}</ul>
            ) : (
              <div role="group" aria-label={cardLabel(cardId)} className={styles.group}>
                {!fingers && <Card cardId={cardId} width={20} />}
                <ul className={styles.boxes}>
                  {once && <li aria-hidden="true">{prefix}</li>}
                  {buttons}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * D3 and D7: the card in question, to be read and not pressed, and one button per
 * option. Focus stays inside.
 */
export function ChoiceDialog({ view, pending, onDecide, agentCardId }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const choices = useRef<HTMLUListElement>(null);
  const titleId = useId();
  const instance = pending.options.map(cardOf).find((card) => card !== null) ?? null;
  const cardId =
    pending.kind === "order"
      ? null
      : pending.kind === "defence"
        ? (agentCardId ?? null)
        : instance === null
          ? null
          : cardIdOf(view, instance);
  const title =
    pending.kind === "defer"
      ? "Resolve the text now or later"
      : pending.kind === "defence"
        ? "Defend against Agent"
        : pending.kind === "order"
          ? "Order immediate effects"
          : "Choose one";
  useModalFocus(ref);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new decision moves the focus to its first choice
  useEffect(() => {
    choices.current?.querySelector("button")?.focus();
  }, [pending.id]);

  return (
    <div className={`${dialogs.backdrop} ${styles.backdrop}`}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${dialogs.dialog} ${styles.dialog}`}
      >
        <h2 id={titleId} className={styles.title}>
          {title}
          {cardId === null ? "" : `: ${cardLabel(cardId)}`}
        </h2>
        {cardId === null ? null : (
          <div className={styles.picture}>
            <ZoomCard cardId={cardId} width={160} />
          </div>
        )}
        {pending.kind === "defence" ? (
          <p>
            {cardId === null
              ? "An Agent action is about to affect you or your Base."
              : `Agent actions: ${cardTexts(cardId)[0] ?? "An Agent action is about to affect you or your Base."}`}
          </p>
        ) : null}
        <ul ref={choices} className={`${dialogs.scroll} ${styles.choices}`}>
          {pending.options.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                className={styles.option}
                onClick={() => {
                  onDecide(pending.id, option.id);
                }}
              >
                {pending.kind === "defence" && option.id === "decline" ? "Decline" : option.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
