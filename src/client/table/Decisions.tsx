// Decisions that have an interaction of their own (architecture, Behaviour):
// D2 lists the Main Action boxes grouped by card; D3, D7, D12 and D13 are
// dialogs over the table. Every control is named by the engine's label, with
// player names.

import { useEffect, useId, useRef } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { Card, cardLabel } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { decisionTitle, HIDE_CHOICES, withNames } from "../words/decisions.ts";
import {
  cardQuestion,
  DECLINE,
  defenceTitle,
  effectsOf,
  type CardQuestion,
  type Effect,
} from "../words/question.ts";
import { byCard, type Asked, type Option } from "./card-options.ts";
import styles from "./Decisions.module.css";
import { useArming } from "./desk-choice.ts";
import type { LogEvent } from "./Log.tsx";

export const MAIN_ACTION = "main_action";
/** D3 "do one", D7 resolve now or later, D12 defence and D13 the order of effects. */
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
}

/** The engine's "Terran Outpost: Draft" without the card, which the group says. */
function boxText(label: string, cardId: string | null): string {
  const card = cardId === null ? "" : `${cardName(cardId)}: `;
  return label.startsWith(card) ? label.slice(card.length) : label;
}

/**
 * D2: one group per card, in the order the engine lists them, with its image. A button shows the box
 * and is named by the whole label. The card's name is written once, where two cards offer a box.
 */
export function MainActionBoxes({ view, pending, onDecide }: Props) {
  const groups = byCard(view, pending);
  return (
    <ul className={styles.groups}>
      {[...groups].map(([card, options]) => {
        const cardId = card?.cardId ?? null;
        const buttons = options.map((option) => {
          const label = withNames(option.label, view.players);
          return (
            <li key={option.id}>
              <button
                type="button"
                className={styles.option}
                aria-label={label}
                onClick={() => {
                  onDecide(pending.id, option.id);
                }}
              >
                {boxText(label, cardId)}
              </button>
            </li>
          );
        });
        return (
          <li key={card?.instance ?? "none"}>
            {cardId === null ? (
              <ul className={styles.boxes}>{buttons}</ul>
            ) : (
              <div
                role="group"
                aria-label={cardLabel(cardId)}
                className={styles.group}
                data-boxes={card?.instance}
              >
                <Card cardId={cardId} width={20} />
                {groups.size > 1 && <span className={styles.card}>{cardName(cardId)}</span>}
                <ul className={styles.boxes}>{buttons}</ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Room for the focus ring between a box and the edge of the bar. */
const RING = 6;

/**
 * Gives the focus to the first box of a card in the bar of `table`, with its ring also after a click.
 * A bar with many boxes scrolls to it, also when it has the focus already. The page never does, as
 * the browser would make it: the bar is always in view.
 */
export function showBoxes(table: HTMLElement | null, instance: string): void {
  const box = table?.querySelector<HTMLElement>(`[data-boxes="${instance}"] button`);
  const bar = box?.closest("section");
  if (box == null || bar == null) return;
  box.focus({ focusVisible: true, preventScroll: true });
  const [inner, outer] = [box.getBoundingClientRect(), bar.getBoundingClientRect()];
  bar.scrollTop +=
    Math.min(0, inner.top - RING - outer.top) + Math.max(0, inner.bottom + RING - outer.bottom);
}

interface DialogProps extends Props {
  /** What this seat was told, oldest first: it names a card that has just left the table. */
  readonly history?: readonly LogEvent[];
  /** Sets the decision aside. Escape does the same. */
  readonly onHide: () => void;
  /** Opened by "Show choices": the second press of a double click must answer nothing. */
  readonly reopened: boolean;
}

function titleOf(view: GameView, pending: Asked, cardId: string | null): string {
  const played = defenceTitle(view, pending);
  if (played !== null) return played;
  const title = decisionTitle(pending.kind);
  return cardId === null ? title : `${title}: ${cardLabel(cardId)}`;
}

interface AnswerProps extends Props {
  readonly option: Option;
}

/** The button that sends one option. */
function Answer({ view, pending, onDecide, option }: AnswerProps) {
  return (
    <button
      type="button"
      className={styles.option}
      onClick={() => {
        onDecide(pending.id, option.id);
      }}
    >
      {withNames(option.label, view.players)}
    </button>
  );
}

interface BodyProps extends Props {
  /** The id of what describes the dialog: a screen reader says it with the title. */
  readonly saysId: string;
}

/** D13: each effect with its card and what it does, in the engine's order. */
function Effects({
  saysId,
  effects,
  ...props
}: BodyProps & { readonly effects: readonly Effect[] }) {
  return (
    <>
      <p id={saysId}>Which effect resolves next?</p>
      <ul className={styles.effects} aria-label="Effects">
        {effects.map(({ option, cardId, text, resolver }) => (
          <li key={option.id} className={styles.about}>
            {cardId !== null && (
              <span className={styles.effectCard}>
                <Card cardId={cardId} width={80} />
              </span>
            )}
            <div className={styles.text}>
              {cardId !== null && <h3>{cardLabel(cardId)}</h3>}
              {text !== null && <p>{text}</p>}
              {resolver !== null && <p>{resolver}</p>}
              <Answer {...props} option={option} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** D3, D7 and D12: the card in question with its text, and "Do not defend" apart from the rest. */
function OneCard({ saysId, question, ...props }: BodyProps & { readonly question: CardQuestion }) {
  const { cardId, warning, texts, note, options } = question;
  return (
    <div className={styles.about}>
      {cardId !== null && (
        <span className={styles.oneCard}>
          <Card cardId={cardId} width={120} />
        </span>
      )}
      <div className={styles.text}>
        <div id={saysId} className={styles.says}>
          {warning !== null && (
            <p>
              <strong>{warning}</strong>
            </p>
          )}
          {[...texts, note].map((line) => line !== null && <p key={line}>{line}</p>)}
        </div>
        <ul className={styles.choices}>
          {options.map((option) => (
            <li key={option.id} className={option.id === DECLINE ? styles.apart : undefined}>
              <Answer {...props} option={option} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The kinds with cards to compare first: the dialog takes the focus, so a stray key sends nothing. */
const READ_FIRST: ReadonlySet<string> = new Set(["defence", "order"]);

/**
 * D3, D7, D12 and D13: a dialog over the table. Focus stays inside. Give it the decision's kind as
 * its key: where the focus goes in is fixed when it opens.
 */
export function ChoiceDialog({ history, onHide, reopened, ...props }: DialogProps) {
  const { view, pending } = props;
  const question = pending.kind === "order" ? null : cardQuestion(view, pending, history);
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const saysId = useId();
  const readFirst = READ_FIRST.has(pending.kind);
  const arming = useArming<HTMLDivElement>(reopened);
  useModalFocus(ref, { initialFocus: readFirst ? "root" : "first", onEscape: onHide });

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new decision is read from its top and moves the focus to where it goes in
  useEffect(() => {
    // In a low window the dialog scrolls, and not its body.
    for (const part of [ref.current, body.current]) if (part !== null) part.scrollTop = 0;
    if (readFirst) ref.current?.focus({ preventScroll: true });
    else ref.current?.querySelector("button")?.focus();
    // Shown again it was read before: in a small window the first answer comes into view.
    if (reopened) ref.current?.querySelector("li button")?.scrollIntoView?.({ block: "nearest" });
  }, [pending.id]);

  return (
    <div className={styles.backdrop} {...arming}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={saysId}
        tabIndex={readFirst ? -1 : undefined}
        data-focus-self={readFirst ? "" : undefined}
        className={styles.dialog}
      >
        <h2 id={titleId} className={styles.title}>
          {titleOf(view, pending, question?.cardId ?? null)}
        </h2>
        <div ref={body} className={styles.body}>
          {question === null ? (
            <Effects {...props} saysId={saysId} effects={effectsOf(view, pending, history)} />
          ) : (
            <OneCard {...props} saysId={saysId} question={question} />
          )}
        </div>
        <button type="button" className={styles.hide} onClick={onHide}>
          {HIDE_CHOICES}
        </button>
      </div>
    </div>
  );
}

/**
 * In the bar while the dialog is set aside: it opens the dialog again. It takes the focus, and gives
 * it back to the control that had it before the dialog, so that the dialog returns it there.
 */
export function ShowChoices({
  className,
  onShow,
}: {
  readonly className: string;
  readonly onShow: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const from = useRef<HTMLElement | null>(null);
  // The dialog that has just closed gave the focus back before this runs.
  useEffect(() => {
    const at = document.activeElement;
    if (at === ref.current) return;
    from.current = at instanceof HTMLElement ? at : null;
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      className={className}
      aria-haspopup="dialog"
      onClick={() => {
        from.current?.focus({ preventScroll: true });
        onShow();
      }}
    >
      Show choices
    </button>
  );
}
