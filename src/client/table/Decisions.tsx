// Decisions that have an interaction of their own (architecture, Behaviour):
// D2 lists the Main Action boxes grouped by card; D3, D7, D12 and D13 are
// dialogs over the table. Every control is named by the engine's label, with
// player names.

import { useEffect, useId, useRef } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName, cardTexts } from "../cards.ts";
import { Card, cardLabel } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { HIDE_CHOICES, withNames } from "../words/decisions.ts";
import { DEFENCE_NOTE, declineLast, defenceTitle } from "../words/defence.ts";
import { cardIdOf } from "./card-options.ts";
import styles from "./Decisions.module.css";
import { useArming } from "./desk-choice.ts";
import type { LogEvent } from "./Log.tsx";

type Pending = NonNullable<GameView["pending"]>;
export type Asked = Extract<Pending, { options: unknown }>;
type Option = Asked["options"][number];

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

function cardOf(option: Option): string | null {
  return typeof option.card === "string" ? option.card : null;
}

/** The instances of the cards that D2 offers a box of: the Base highlights them. */
export function boxCards(pending: Asked): ReadonlySet<string> {
  const cards = pending.options.map(cardOf).filter((card): card is string => card !== null);
  return new Set(cards);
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
  const groups = new Map<string | null, Option[]>();
  for (const option of pending.options) {
    const key = cardOf(option);
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return (
    <ul className={styles.groups}>
      {[...groups].map(([instance, options]) => {
        const cardId = instance === null ? null : cardIdOf(view, instance);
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
          <li key={instance ?? "none"}>
            {cardId === null ? (
              <ul className={styles.boxes}>{buttons}</ul>
            ) : (
              <div role="group" aria-label={cardLabel(cardId)} className={styles.group}>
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

interface ChoiceProps extends Props {
  /** What this seat was told, oldest first: it names a card that has just left the table. */
  readonly history?: readonly LogEvent[];
}

interface DialogProps extends ChoiceProps {
  /** Sets the decision aside. Escape does the same. */
  readonly onHide: () => void;
  /** Opened by "Show choices": the second press of a double click must answer nothing. */
  readonly reopened: boolean;
}

type Asks = Pick<Props, "view" | "pending">;

/** The card that the options name: the one a D3 or D7 is about. */
function subjectOf({ view, pending }: Asks): string | null {
  const instance = pending.options.map(cardOf).find((card) => card !== null) ?? null;
  return instance === null ? null : cardIdOf(view, instance);
}

function titleOf({ view, pending }: Asks): string {
  if (pending.kind === "order") return "Order immediate effects";
  const defence = pending.kind === "defence";
  const played = defenceTitle(view, pending);
  if (played !== null) return played;
  const cardId = defence ? view.play.at(-1)?.cardId : subjectOf({ view, pending });
  const title = defence
    ? "Defend against Agent"
    : pending.kind === "defer"
      ? "Resolve the text now or later"
      : "Choose one";
  return cardId == null ? title : `${title}: ${cardLabel(cardId)}`;
}

interface AnswerProps extends Props {
  readonly option: Option;
  readonly className?: string;
}

/** The button that sends one option. */
function Answer({ view, pending, onDecide, option, className = styles.option }: AnswerProps) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        onDecide(pending.id, option.id);
      }}
    >
      {withNames(option.label, view.players)}
    </button>
  );
}

/** D13: each effect with its card and what it does, in the engine's order. */
function Effects({ history = [], ...props }: ChoiceProps) {
  const { view, pending } = props;
  /** A card drafted into another hand is nowhere on the table: its event still names it. */
  const drafted = (instance: string) =>
    history.flatMap((event) =>
      event.type === "card_drafted" && event.card.instance === instance ? [event.card.cardId] : [],
    )[0] ?? null;
  return (
    <>
      <p>Which effect resolves next?</p>
      <ul className={styles.effects} aria-label="Effects">
        {pending.options.map((option) => {
          const instance = cardOf(option);
          const cardId = instance === null ? null : (cardIdOf(view, instance) ?? drafted(instance));
          const other = view.players.find(
            ({ seat }) => seat === option.actor && seat !== pending.seat,
          );
          return (
            <li key={option.id} className={styles.about}>
              {cardId !== null && (
                <span className={styles.effectCard}>
                  <Card cardId={cardId} width={80} />
                </span>
              )}
              <div className={styles.text}>
                {cardId !== null && (
                  <>
                    <h3>{cardLabel(cardId)}</h3>
                    <p>{cardTexts(cardId)[0]}</p>
                  </>
                )}
                {other !== undefined && <p>{other.name} resolves this effect.</p>}
                <Answer {...props} option={option} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * The actions that affect the one player who was chosen for them (`affectedBy` of the engine). A
 * Flip or a Discard of each opponent also reaches players whom nobody targeted: Double Agent Flips
 * the neighbours of its target.
 */
const TARGETS_YOU: ReadonlySet<unknown> = new Set([
  "steal_credits",
  "steal_module",
  "opponent_resells",
  "target_discards",
  "that_opponent_discards",
  "look_at_opponent_hand",
]);

/** The engine says which action a defence is against, and asks only a player whom it affects. */
function targetsYou({ options }: Asked): boolean {
  return options.some(
    ({ action }) =>
      typeof action === "object" &&
      action !== null &&
      "op" in action &&
      TARGETS_YOU.has(action["op"]),
  );
}

/** D12: the Agent in play with its printed actions, and "Do not defend" apart from the rest. */
function Defence(props: Props) {
  const { view, pending } = props;
  const agent = view.play.at(-1)?.cardId ?? null;
  const actions = agent === null ? undefined : cardTexts(agent)[0];
  return (
    <div className={styles.about}>
      {agent !== null && (
        <span className={styles.agentCard}>
          <Card cardId={agent} width={120} />
        </span>
      )}
      <div className={styles.text}>
        {targetsYou(pending) && (
          <p>
            <strong>You are a target.</strong>
          </p>
        )}
        <p>{actions ?? "An Agent action is about to affect you or your Base."}</p>
        <p>{DEFENCE_NOTE}</p>
        <ul className={styles.choices}>
          {declineLast(pending.options).map((option) => (
            <li key={option.id} className={option.id === "decline" ? styles.apart : undefined}>
              <Answer {...props} option={option} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** D3 and D7: the card in question and one button per option. */
function OneCard(props: Props) {
  const cardId = subjectOf(props);
  return (
    <>
      {cardId === null ? null : <Card cardId={cardId} width={160} />}
      <ul className={styles.choices}>
        {props.pending.options.map((option) => (
          <li key={option.id}>
            <Answer {...props} option={option} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** The kinds with cards to compare first: the dialog takes the focus, so a stray key sends nothing. */
const READ_FIRST: ReadonlySet<string> = new Set(["defence", "order"]);

/**
 * D3, D7, D12 and D13: a dialog over the table. Focus stays inside. Give it the decision's kind as
 * its key: where the focus goes in is fixed when it opens.
 */
export function ChoiceDialog({ history, onHide, reopened, ...props }: DialogProps) {
  const { pending } = props;
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const wide = READ_FIRST.has(pending.kind);
  const arming = useArming<HTMLDivElement>(reopened);
  useModalFocus(ref, { initialFocus: wide ? "root" : "first", onEscape: onHide });

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new decision is read from its top and moves the focus to where it goes in
  useEffect(() => {
    if (wide) {
      // In a low window the dialog scrolls, and not its body.
      for (const part of [ref.current, body.current]) if (part !== null) part.scrollTop = 0;
      ref.current?.focus({ preventScroll: true });
    } else ref.current?.querySelector("button")?.focus();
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
        tabIndex={wide ? -1 : undefined}
        data-focus-self={wide ? "" : undefined}
        className={wide ? `${styles.dialog} ${styles.wide}` : styles.dialog}
      >
        <h2 id={titleId} className={styles.title}>
          {titleOf(props)}
        </h2>
        {wide ? (
          <div ref={body} className={styles.body}>
            {pending.kind === "order" ? (
              <Effects {...props} history={history} />
            ) : (
              <Defence {...props} />
            )}
          </div>
        ) : (
          <OneCard {...props} />
        )}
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
