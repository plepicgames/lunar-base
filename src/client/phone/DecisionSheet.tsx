// The sheet of a pending decision (architecture, Phone table, Decisions). It
// shows what the choice is about beside the buttons that send: a card with its
// text, the players with their counters, or a switch for each Station and one
// Confirm. Anything else, a new kind included, is the list of options, one
// button each, so no decision can be unplayable. Only a `CommitButton` sends:
// a switch only chooses. "Hide and look at the table" closes the sheet, and
// the prompt opens it again. The foot keeps Confirm and Hide in one place,
// 16 px apart, whatever the body holds. A tap on a card opens the reader over
// the sheet, which sends nothing; a card of an order shows the start of its text.

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import type { GameState } from "../connection.ts";
import { offersOf } from "../table/card-options.ts";
import { CommitButton } from "./CommitButton.tsx";
import {
  bodyOf,
  bodyTitle,
  type Body,
  type EffectChoice,
  type PlayerChoice,
} from "./decision-body.ts";
import { optionGroups, type Asked, type Choice } from "./decision-model.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import { Badge } from "./Players.tsx";
import { useOwnBox } from "./press.ts";
import type { SheetParts } from "./Sheet.tsx";
import { ConfirmStations, StationFace, StationSwitches, You } from "./StationSwitches.tsx";
import { whereIs, type Group } from "./ui.ts";
import { COUNTERS, countOf } from "../words/goal.ts";
import { decisionTitle, HIDE_CHOICES, ofKind } from "../words/decisions.ts";
import { DECLINE, type CardQuestion } from "../words/question.ts";
import styles from "./DecisionSheet.module.css";
import sheet from "./Sheet.module.css";

interface DecisionSheetProps {
  readonly view: GameView;
  readonly asked: Asked | null;
  readonly history: GameState["events"];
  /** The Stations switched on, kept by the table while the sheet is hidden. */
  readonly chosen: ReadonlySet<number>;
  readonly onChoose: (seats: ReadonlySet<number>) => void;
  /** The sheet came over the table by itself: it offers to hide. */
  readonly hides: boolean;
  /** A phone on its side: the prompt's button that opened the list lies under the list's top. */
  readonly onSide?: boolean;
  /** The hand just looked at, which the choice may turn on. */
  readonly look: { readonly label: string; readonly onOpen: () => void } | null;
  /** Opens the reader on a card of `group`. */
  readonly onRead: (group: Group) => (instance: string) => void;
  readonly onClose: () => void;
}

/** What the sheet holds for your pending decision. */
export function decisionParts(props: DecisionSheetProps): SheetParts {
  const { view, asked, chosen, onChoose, hides, onSide = false, look, onRead, onClose } = props;
  if (asked === null) {
    return {
      title: "Your decision",
      body: <p className={sheet.hint}>Nothing is asked of you now.</p>,
    };
  }
  const body = bodyOf(view, asked, props.history);
  // On its side "Do not Build" stands in the foot: a second tap on "List…" must not reach it.
  const apart = onSide && asked.kind === "build" ? optionGroups(view, asked).filter(isLoose) : [];
  const last = apart.flatMap(({ choices }) => choices);
  const foot = (body.kind === "stations" || hides || look !== null || last.length > 0) && (
    <div className={styles.foot}>
      {last.map((choice) => (
        <Send key={`${choice.decision}:${choice.option}`} choice={choice} onSent={onClose} />
      ))}
      {body.kind === "stations" && (
        <ConfirmStations
          view={view}
          asked={asked}
          flip={body.flip}
          chosen={chosen}
          onSent={onClose}
        />
      )}
      {(hides || look !== null) && (
        <div className={styles.ways}>
          {look !== null && (
            <button type="button" className={styles.way} onClick={look.onOpen}>
              {look.label}
            </button>
          )}
          {hides && <Hide onPress={onClose} />}
        </div>
      )}
    </div>
  );
  return {
    title: bodyTitle(view, asked) ?? decisionTitle(asked.kind),
    body: (
      <div className={styles.content}>
        <Content
          view={view}
          asked={asked}
          body={body}
          chosen={chosen}
          onChoose={onChoose}
          onRead={onRead}
          onSent={onClose}
          apart={last.length > 0}
        />
      </div>
    ),
    foot: foot === false ? undefined : foot,
  };
}

/** The options of a Build that name no Module. */
const isLoose = ({ title }: { readonly title: string | null }) => title === null;

/** A tap that just misses Confirm or the last option is not a tap on this one. */
function Hide({ onPress }: { readonly onPress: () => void }) {
  return (
    <button type="button" className={styles.way} {...useOwnBox(onPress)}>
      {HIDE_CHOICES}
    </button>
  );
}

interface ContentProps extends Pick<DecisionSheetProps, "view" | "chosen" | "onChoose" | "onRead"> {
  readonly asked: Asked;
  readonly body: Body;
  readonly onSent: () => void;
  /** The foot holds the options that name no card. */
  readonly apart: boolean;
}

function Content({ view, asked, body, chosen, onChoose, onRead, onSent, apart }: ContentProps) {
  switch (body.kind) {
    case "card":
      return <CardChoice {...body} onRead={onRead} onSent={onSent} />;
    case "cards":
      return (
        <ul className={styles.rows} aria-label="Cards">
          {body.items.map((effect) => (
            <li key={effect.choice.option} className={styles.cardRow}>
              <OrderCard {...effect} view={view} onRead={onRead} />
              {effect.resolver !== null && <p className={styles.resolver}>{effect.resolver}</p>}
              <Send choice={effect.choice} onSent={onSent} />
            </li>
          ))}
        </ul>
      );
    case "players":
      return <Players view={view} {...body} onSent={onSent} />;
    case "stations":
      return <StationSwitches view={view} {...body} chosen={chosen} onChoose={onChoose} />;
    case "list":
      return <OptionList view={view} asked={asked} onSent={onSent} apart={apart} />;
  }
}

interface SendProps {
  readonly choice: Choice;
  readonly onSent: () => void;
}

function Send({ choice, onSent }: SendProps) {
  return (
    <CommitButton
      key={`${choice.decision}:${choice.option}`}
      className={choice.option === DECLINE ? `${sheet.option} ${styles.quiet}` : sheet.option}
      choice={choice}
      onSent={onSent}
    >
      {choice.label}
    </CommitButton>
  );
}

type OrderCardProps = Pick<DecisionSheetProps, "view" | "onRead"> &
  Pick<EffectChoice, "option" | "cardId" | "text">;

/**
 * A card of an order, small, with what it does. A tap reads it whole. A card that no group holds
 * has no reader, so its text is never cut.
 */
function OrderCard({ view, option, cardId, text, onRead }: OrderCardProps) {
  if (cardId === null) return null;
  const instance = String(option.card);
  const group = whereIs(view, instance);
  const content = (
    <>
      <span className={styles.face}>
        <PhoneCard cardId={cardId} large />
      </span>
      <span className={styles.text}>
        <span className={styles.name}>
          <b>{cardName(cardId)}</b>
          {group !== null && <i aria-hidden="true">Read</i>}
        </span>
        <span className={styles.does}>{text}</span>
      </span>
    </>
  );
  if (group === null) {
    return (
      <div className={styles.card} data-small="">
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={styles.card}
      data-small=""
      data-read=""
      onClick={() => {
        onRead(group)(instance);
      }}
    >
      {content}
    </button>
  );
}

type CardAndTextProps = Pick<ContentProps, "onRead"> & Omit<CardQuestion, "options">;

/** A card and its printed text as real text. A tap on the card reads that one card at full size. */
function CardAndText({ cardId, warning, texts, note, onRead }: CardAndTextProps) {
  return (
    <div className={styles.card}>
      {cardId !== null && (
        <button
          type="button"
          className={styles.face}
          aria-label={`Read ${cardName(cardId)}`}
          aria-haspopup="dialog"
          onClick={() => {
            const cards = [{ instance: cardId, cardId }];
            onRead({ kind: "named", from: "Your decision", cards })(cardId);
          }}
        >
          <PhoneCard cardId={cardId} large />
        </button>
      )}
      <div className={styles.text}>
        <div className={styles.heading}>
          {cardId !== null && <h3>{cardName(cardId)}</h3>}
          {warning !== null && <strong>{warning}</strong>}
        </div>
        {texts.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {note !== null && <p className={styles.note}>{note}</p>}
      </div>
    </div>
  );
}

function CardChoice({
  choices,
  onSent,
  ...about
}: Extract<Body, { kind: "card" }> & Pick<ContentProps, "onRead" | "onSent">) {
  return (
    <div className={styles.choice}>
      <CardAndText {...about} />
      <section className={sheet.options} aria-label="Options">
        {choices.map((choice) => (
          <Send key={`${choice.decision}:${choice.option}`} choice={choice} onSent={onSent} />
        ))}
      </section>
    </div>
  );
}

function Counters({ player }: { readonly player: PlayerChoice["player"] }) {
  return (
    <span className={styles.counters}>
      {COUNTERS.map(([counter, name, badge]) => {
        const value = countOf(player, counter);
        return (
          <span key={counter} role="img" aria-label={`${String(value)} ${name}`}>
            <Badge name={badge} />
            {value}
          </span>
        );
      })}
    </span>
  );
}

function Players({
  view,
  items,
  stations,
  onSent,
}: Extract<Body, { kind: "players" }> & {
  readonly view: GameView;
  readonly onSent: () => void;
}) {
  const own = view.players.find(({ seat }) => seat === view.you)?.base.station;
  return (
    <>
      {stations && own !== undefined && (
        <p className={sheet.hint}>Your Station now: {cardName(own.cardId)}</p>
      )}
      <ul className={styles.rows} aria-label="Players">
        {items.map(({ player, choice }) => (
          <li key={choice.option} className={styles.player}>
            {stations && <StationFace player={player} />}
            <span className={styles.who}>
              <b>
                <You view={view} player={player} />
              </b>
              <Counters player={player} />
              <span className={styles.side}>
                {stations
                  ? cardName(player.base.station.cardId)
                  : `Hand ${String(player.handSize)}`}
              </span>
            </span>
            <Send choice={choice} onSent={onSent} />
          </li>
        ))}
      </ul>
    </>
  );
}

const LIST_HINTS: Readonly<Record<string, string>> = {
  main_action: "Or tap a glowing card on your Base to read it first.",
  steal_module: "Or tap a glowing Module on its Base to read it first.",
};

/** One button for each option, a main action's and a Build's under the name of their card. */
function OptionList({
  view,
  asked,
  onSent,
  apart,
}: Pick<ContentProps, "view" | "asked" | "onSent" | "apart">) {
  const groups = optionGroups(view, asked).filter((group) => !apart || !isLoose(group));
  const glows = offersOf(view, asked).some(({ card }) => card !== null);
  const hint = glows ? ofKind(LIST_HINTS, asked.kind) : undefined;
  return (
    <>
      {hint !== undefined && <p className={sheet.hint}>{hint}</p>}
      {groups.map(({ title, choices }, at) => (
        <section
          // Two Modules of one name are two groups of the same title.
          key={at}
          className={sheet.options}
          aria-label={title ?? "Options"}
        >
          {title !== null && <h3>{title}</h3>}
          {choices.map((choice) => (
            <Send key={`${choice.decision}:${choice.option}`} choice={choice} onSent={onSent} />
          ))}
        </section>
      ))}
    </>
  );
}
