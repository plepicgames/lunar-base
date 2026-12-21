// The sheet of a pending decision (architecture, Phone table, Decisions). It
// shows what the choice is about beside the buttons that send: a card with its
// text, the players with their counters, or a switch for each Station and one
// Confirm. Anything else, a new kind included, is the list of options, one
// button each, so no decision can be unplayable. Only a `CommitButton` sends:
// a switch only chooses. "Hide and look at the table" closes the sheet, and
// the prompt opens it again. The foot keeps Confirm and Hide in one place,
// 16 px apart, whatever the body holds.

import type { ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName, cardTexts } from "../cards.ts";
import { CommitButton } from "./CommitButton.tsx";
import { bodyOf, bodyTitle, type Body, type PlayerChoice } from "./decision-body.ts";
import { optionGroups, sheetTitle, type Asked, type Choice } from "./decision-model.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import { Badge } from "./Players.tsx";
import { Sheet } from "./Sheet.tsx";
import { ConfirmStations, StationFace, StationSwitches, you } from "./StationSwitches.tsx";
import styles from "./DecisionSheet.module.css";
import sheet from "./Sheet.module.css";

interface DecisionSheetProps {
  readonly view: GameView;
  readonly asked: Asked | null;
  /** The Stations switched on, kept by the table while the sheet is hidden. */
  readonly chosen: ReadonlySet<number>;
  readonly onChoose: (seats: ReadonlySet<number>) => void;
  /** The sheet came over the table by itself: it offers to hide. */
  readonly hides: boolean;
  /** The hand just looked at, which the choice may turn on. */
  readonly look: { readonly label: string; readonly onOpen: () => void } | null;
  readonly onClose: () => void;
}

export function DecisionSheet(props: DecisionSheetProps) {
  const { view, asked, chosen, onChoose, hides, look, onClose } = props;
  if (asked === null) {
    return (
      <Sheet title="Your decision" onClose={onClose}>
        <p className={sheet.hint}>Nothing is asked of you now.</p>
      </Sheet>
    );
  }
  const body = bodyOf(view, asked);
  const foot = (body.kind === "stations" || hides || look !== null) && (
    <div className={styles.foot}>
      {body.kind === "stations" && (
        <ConfirmStations view={view} sets={body.sets} chosen={chosen} onSent={onClose} />
      )}
      {(hides || look !== null) && (
        <div className={styles.ways}>
          {look !== null && (
            <button type="button" className={styles.way} onClick={look.onOpen}>
              {look.label}
            </button>
          )}
          {hides && (
            <button type="button" className={styles.way} onClick={onClose}>
              Hide and look at the table
            </button>
          )}
        </div>
      )}
    </div>
  );
  return (
    <Sheet
      title={bodyTitle(view, asked) ?? sheetTitle(asked.kind)}
      onClose={onClose}
      foot={foot === false ? undefined : foot}
    >
      <Content
        view={view}
        asked={asked}
        body={body}
        chosen={chosen}
        onChoose={onChoose}
        onSent={onClose}
      />
    </Sheet>
  );
}

interface ContentProps extends Pick<DecisionSheetProps, "view" | "chosen" | "onChoose"> {
  readonly asked: Asked;
  readonly body: Body;
  readonly onSent: () => void;
}

function Content({ view, asked, body, chosen, onChoose, onSent }: ContentProps) {
  switch (body.kind) {
    case "card":
      return <CardChoice {...body} onSent={onSent} />;
    case "cards":
      return (
        <ul className={styles.rows} aria-label="Cards">
          {body.items.map(({ cardId, choice }) => (
            <li key={choice.option} className={styles.cardRow}>
              <CardAndText cardId={cardId} small />
              <Send choice={choice} onSent={onSent} />
            </li>
          ))}
        </ul>
      );
    case "players":
      return <Players view={view} {...body} onSent={onSent} />;
    case "stations":
      return <StationSwitches view={view} {...body} chosen={chosen} onChoose={onChoose} />;
    case "list":
      return <OptionList view={view} asked={asked} onSent={onSent} />;
  }
}

interface SendProps {
  readonly choice: Choice;
  readonly onSent: () => void;
  readonly quiet?: boolean;
}

function Send({ choice, onSent, quiet = false }: SendProps) {
  return (
    <CommitButton
      key={`${choice.decision}:${choice.option}`}
      className={quiet ? `${sheet.option} ${styles.quiet}` : sheet.option}
      choice={choice}
      onSent={onSent}
    >
      {choice.label}
    </CommitButton>
  );
}

/** A card and its printed text as real text; small, only what it does, which its first block says. */
function CardAndText({
  cardId,
  small = false,
  children,
}: {
  readonly cardId: string;
  readonly small?: boolean;
  readonly children?: ReactNode;
}) {
  const texts = cardTexts(cardId);
  return (
    <div className={styles.card} data-small={small ? "" : undefined}>
      <span className={styles.face}>
        <PhoneCard cardId={cardId} large />
      </span>
      <div className={styles.text}>
        <h3>{cardName(cardId)}</h3>
        {(small ? texts.slice(0, 1) : texts).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {children}
      </div>
    </div>
  );
}

function CardChoice({
  cardId,
  note,
  choices,
  quiet,
  onSent,
}: Extract<Body, { kind: "card" }> & { readonly onSent: () => void }) {
  return (
    <div className={styles.choice}>
      <CardAndText cardId={cardId}>
        {note !== null && <p className={styles.note}>{note}</p>}
      </CardAndText>
      <section className={sheet.options} aria-label="Options">
        {choices.map((choice) => (
          <Send
            key={`${choice.decision}:${choice.option}`}
            choice={choice}
            onSent={onSent}
            quiet={choice.option === quiet}
          />
        ))}
      </section>
    </div>
  );
}

function Counters({ player }: { readonly player: PlayerChoice["player"] }) {
  const { credits, colonists, achievements } = player;
  return (
    <span className={styles.counters}>
      <span aria-label={`${String(credits)} Credits`}>
        <Badge name="credits" />
        {credits}
      </span>
      <span aria-label={`${String(colonists)} colonists`}>
        <Badge name="colonists" />
        {colonists}
      </span>
      <span aria-label={`${String(achievements.length)} achievements`}>
        <Badge name="scientific-achievement" />
        {achievements.length}
      </span>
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
              <b>{you(view, player)}</b>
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
function OptionList({ view, asked, onSent }: Pick<ContentProps, "view" | "asked" | "onSent">) {
  const hint = LIST_HINTS[asked.kind];
  return (
    <>
      {hint !== undefined && <p className={sheet.hint}>{hint}</p>}
      {optionGroups(view, asked).map(({ title, choices }, at) => (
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
