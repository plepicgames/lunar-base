// The table as pictures (architecture, Screens): opponents rail, Supply with
// the Deck and Discard counts, the Base area, the log, the decision bar, your
// hand and your counters. It draws `view` and holds no rules. The elements are
// in tab order, the grid places them: decision, hand, Base, Supply, opponents,
// log.

import type { GameView } from "../../protocol/messages.ts";
import { useId, useRef, useState } from "react";
import { Card, DECK_BACK } from "../cards/Card.tsx";
import { influenceId, supplyInfluenceText } from "../cards.ts";
import { ZoomCard } from "../cards/Zoom.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { BaseView } from "./BaseView.tsx";
import { BUILD, BuildBar, useBuild, type Build } from "./build/Build.tsx";
import { cardOptions, optionCard, strandedOptions, yourDecision } from "./card-options.ts";
import { Counters } from "./Counters.tsx";
import {
  ChoiceDialog,
  DIALOG_KINDS,
  MAIN_ACTION,
  MainActionBoxes,
  boxCards,
} from "./Decisions.tsx";
import { FlipButtons, StationButton, flipAsks, flipOf, type Flip } from "./flip/Flip.tsx";
import { Hand, useCardWidths, type HandAction } from "./Hand.tsx";
import { Log, ZoomDialog, type LogEvent } from "./Log.tsx";
import { useCardMotion } from "./motion.ts";
import { ofKind, waitingLine, withNames } from "../words/decisions.ts";
import styles from "./PictureTable.module.css";

interface PictureTableProps {
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
  readonly history?: readonly LogEvent[];
  /** The events of the latest update only: they decide which cards move. */
  readonly events?: readonly LogEvent[];
  readonly onDecide: (decision: string, option: string) => void;
}

type Asked = NonNullable<ReturnType<typeof yourDecision>>;
type Option = Asked["options"][number];

/**
 * What the bar asks of you, by kind, and for a kind that a card or a player's panel answers, where
 * to click. Build has its steps in `BuildBar` and a Flip its sentences in `flipAsks`; a dialog lies
 * over the bar for the kinds it answers.
 */
const INSTRUCTIONS: Readonly<Record<string, readonly [ask: string, where?: string]>> = {
  main_action: ["Choose a Main Action here."],
  agent: ["Play an Agent.", "Click a glowing card in your hand."],
  draft: ["Draft a card.", "Click a glowing card in Supply."],
  discard: ["Discard a card.", "Click a glowing card in your hand."],
  resell: ["Resell a card.", "Click a glowing card in Supply."],
  target: ["Choose a player.", "Use the highlighted player panels."],
  steal_module: ["Steal a Module.", "Click a glowing Module on an opponent's Base."],
  exchange_station: ["Exchange Stations.", "Use the highlighted player panels."],
  choose_one: ["Choose one effect."],
  defer: ["Resolve the Module's text now or later."],
  defence: ["Decide whether to defend."],
  order: ["Choose which effect resolves next."],
};

/** The bar's sentence for you. With no option on the table it points at the bar's own buttons. */
function instruction(kind: string, onTable: boolean): string {
  const [ask, where] = ofKind(INSTRUCTIONS, kind) ?? ["Choose an option."];
  if (where === undefined) return ask;
  return `${ask} ${onTable ? where : "Choose here."}`;
}

interface DecisionProps extends Pick<PictureTableProps, "view" | "onDecide"> {
  /** Your Build decision, when that is what is pending. */
  readonly build: Build | null;
  /** Another player's Base is on the table. */
  readonly away: boolean;
  /** Your Flip, when that is what is pending, and the seats whose Stations you chose. */
  readonly flip: Flip | null;
  readonly selectedStations: ReadonlySet<number>;
}

function Decision({ view, build, away, flip, onDecide, selectedStations }: DecisionProps) {
  const { pending } = view;
  const yours = yourDecision(view) !== null;
  let body;
  if (pending === null) {
    body = (
      <p role="status">{view.result === null ? "Nothing is pending." : "The game is over."}</p>
    );
  } else if ("options" in pending && pending.seat === view.you) {
    // Options that name a card are buttons on the card, not here.
    const stranded = strandedOptions(view);
    // Targets and Modules are buttons on their players and cards; only what
    // those cannot carry comes here.
    const onTable =
      pending.kind === "target" ||
      pending.kind === "steal_module" ||
      pending.kind === "exchange_station";
    const inBar = pending.options.filter((option) =>
      onTable
        ? stranded.has(option.id)
        : optionCard(pending.kind, option) === null || stranded.has(option.id),
    );
    const optionButtons = (
      <ul className={styles.options}>
        {inBar.map((option) => (
          <li key={option.id}>
            <button
              type="button"
              className={styles.option}
              onClick={() => {
                onDecide(pending.id, option.id);
              }}
            >
              {withNames(option.label, view.players)}
            </button>
          </li>
        ))}
      </ul>
    );
    const dialog = DIALOG_KINDS.has(pending.kind);
    const lead = (
      <span data-decision-kind={pending.kind}>
        {flip === null
          ? instruction(pending.kind, inBar.length < pending.options.length)
          : flipAsks(flip)}
      </span>
    );
    body =
      build !== null ? (
        <BuildBar build={build} away={away} onDecide={onDecide} />
      ) : (
        <>
          <p>{lead}</p>
          {dialog ? (
            <ChoiceDialog
              view={view}
              pending={pending}
              onDecide={onDecide}
              agentCardId={view.play.at(-1)?.cardId}
            />
          ) : pending.kind === MAIN_ACTION ? (
            <MainActionBoxes view={view} pending={pending} onDecide={onDecide} />
          ) : pending.kind === "target" ||
            pending.kind === "steal_module" ||
            pending.kind === "exchange_station" ? (
            inBar.length === 0 ? null : (
              optionButtons
            )
          ) : flip !== null ? (
            <FlipButtons view={view} flip={flip} chosen={selectedStations} onDecide={onDecide} />
          ) : (
            optionButtons
          )}
        </>
      );
  } else {
    const who = view.players.find((player) => player.seat === pending.seat)?.name;
    const line = waitingLine(pending.kind, who ?? `Seat ${String(pending.seat + 1)}`);
    body = <p role="status">{line}.</p>;
  }
  return (
    <section
      aria-label={yours ? "Your decision" : "Decision"}
      className={styles.decision}
      data-kind={pending?.kind}
    >
      {body}
    </section>
  );
}

const NO_EVENTS: readonly LogEvent[] = [];

function DiscardDialog({
  cards,
  onClose,
}: {
  readonly cards: GameView["discard"];
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const title = useId();
  useModalFocus(ref);
  return (
    <div className={styles.discardBackdrop}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className={styles.discardDialog}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <h2 id={title}>Discard pile</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
        <div className={styles.discardCards}>
          {cards.map((card) => (
            <ZoomCard key={card.instance} cardId={card.cardId} width={90} />
          ))}
        </div>
      </div>
    </div>
  );
}

function PublicDiscard({
  cards,
  width,
}: {
  readonly cards: GameView["discard"];
  readonly width: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ZoomCard
        cardId={cards.at(-1)?.cardId ?? DECK_BACK}
        width={width}
        pressLabel="View Discard pile"
        onPress={() => {
          setOpen(true);
        }}
      />
      {open && (
        <DiscardDialog
          cards={cards}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/** The Influences of the game by name. A name opens its card to read, which answers nothing. */
function InfluencesInGame({
  names,
  over,
}: {
  readonly names: readonly string[];
  /** What lies over the table and must be seen: a choice dialog's decision, the result, or null. */
  readonly over: string | null;
}) {
  const [reading, setReading] = useState<string | null>(null);
  const [seen, setSeen] = useState(over);
  if (seen !== over) {
    setSeen(over);
    // It takes the place of the card, which stays closed after it.
    if (over !== null) setReading(null);
  }
  return (
    <>
      <section aria-label="Influences in this game" className={styles.influences}>
        <h3 className={styles.heading}>Influences in this game</h3>
        <ul>
          {names.map((name) => {
            const cardId = influenceId(name);
            return (
              <li key={name}>
                {cardId === undefined ? (
                  name
                ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      // Safari gives a pressed button no focus, and the dialog returns it here.
                      event.currentTarget.focus();
                      setReading(cardId);
                    }}
                  >
                    {name}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {reading !== null && (
        <ZoomDialog
          cardId={reading}
          onClose={() => {
            setReading(null);
          }}
        />
      )}
    </>
  );
}

export function PictureTable({
  view,
  log,
  history = [],
  events = NO_EVENTS,
  onDecide,
}: PictureTableProps) {
  const root = useRef<HTMLElement>(null);
  const widths = useCardWidths();
  useCardMotion(root, events);
  const [focus, setFocus] = useState<{ decision: string | undefined; seat: number | null }>({
    decision: undefined,
    seat: null,
  });
  const [selection, setSelection] = useState<{
    decision: string | undefined;
    seats: ReadonlySet<number>;
  }>({ decision: undefined, seats: new Set() });
  const me = view.players.find((player) => player.seat === view.you);
  const opponents = view.players.filter((player) => player.seat !== view.you);
  const options = cardOptions(view);
  const asked = yourDecision(view);
  const targetOptions =
    asked?.kind === "target"
      ? new Map(
          asked.options
            .filter((option) => typeof option.target === "number")
            .map((option) => [option.target as number, option]),
        )
      : new Map<number, Option>();
  const exchangeOptions =
    asked?.kind === "exchange_station"
      ? new Map(
          asked.options
            .filter((option) => typeof option.target === "number")
            .map((option) => [option.target as number, option]),
        )
      : new Map<number, Option>();
  const flip = flipOf(view, asked);
  const moduleOptions = asked?.kind === "steal_module" ? asked.options : [];
  const candidateSeats = new Set(
    moduleOptions
      .map((option) => option.target)
      .filter((seat): seat is number => typeof seat === "number"),
  );
  const firstCandidate = view.players.find((player) => candidateSeats.has(player.seat))?.seat;
  const selectedStations = selection.decision === asked?.id ? selection.seats : new Set<number>();
  const focusedSeat = focus.decision === asked?.id ? focus.seat : null;
  const effectiveFocus = focusedSeat ?? firstCandidate;
  const shown = view.players.find((player) => player.seat === effectiveFocus) ?? me;
  const highlighted =
    asked?.kind === MAIN_ACTION
      ? boxCards(asked)
      : new Set(
          moduleOptions
            .map((option) => option.card)
            .filter((card): card is string => typeof card === "string"),
        );
  const labelOf = (option: Option | undefined) => withNames(option?.label ?? "", view.players);
  const stationButton = (player: GameView["players"][number]) =>
    flip?.offered.has(player.seat) === true && (
      <StationButton
        view={view}
        flip={flip}
        chosen={selectedStations}
        player={player}
        onDecide={onDecide}
        onChoose={(seats) => {
          setSelection({ decision: asked?.id, seats });
        }}
      />
    );
  const decide = (card: string) => {
    const option = options.get(card);
    if (option !== undefined) onDecide(option.decision, option.option);
  };
  // A Module is placed on your own Base: picking one brings it back into focus.
  const away = shown?.seat !== view.you;
  const onPick = () => {
    setFocus({ decision: asked?.id, seat: null });
  };
  const build = useBuild(view, asked?.kind === BUILD ? asked : null, onPick, away);
  const handActions =
    build?.modules ??
    new Map(
      [...options].map(([card, { label, tag }]): [string, HandAction] => [
        card,
        {
          label,
          tag,
          onPress: () => {
            decide(card);
          },
        },
      ]),
    );
  return (
    <section ref={root} aria-label="Table" className={styles.table} data-layout="picture">
      <Decision
        view={view}
        build={build}
        away={away}
        flip={flip}
        onDecide={onDecide}
        selectedStations={selectedStations}
      />
      <div className={styles.mine}>
        <Hand cards={view.hand} actions={handActions} cardWidth={widths.hand} />
        {me === undefined ? null : (
          <div className={styles.you}>
            <Counters
              player={me}
              targets={view.targets}
              label={`${me.name} (you)`}
              influenceCount={
                view.config.influences
                  ? view.hand.filter(
                      (card) => card.cardId.startsWith("inf-") || card.cardId.startsWith("ks-inf-"),
                    ).length
                  : undefined
              }
            />
          </div>
        )}
      </div>
      <div className={styles.board}>
        <section aria-label="Base" className={styles.base}>
          {shown === undefined ? null : (
            <>
              <div className={styles.baseHeading}>
                <h3 className={styles.heading}>
                  {shown.seat === view.you ? "Your Base" : `${shown.name}'s Base`}
                </h3>
                {shown.seat !== view.you && (
                  <button
                    type="button"
                    onClick={() => {
                      setFocus({ decision: asked?.id, seat: view.you });
                    }}
                  >
                    Your Base
                  </button>
                )}
              </div>
              <BaseView
                key={JSON.stringify(shown.base)}
                base={shown.base}
                highlighted={
                  shown.seat === view.you || candidateSeats.has(shown.seat)
                    ? highlighted
                    : undefined
                }
                offer={shown.seat === view.you ? build?.offer : undefined}
                lookLabel={
                  shown.seat === view.you
                    ? "Look at the other side of your Station"
                    : `Look at the other side of ${shown.name}'s Station`
                }
                targets={
                  new Map(
                    moduleOptions
                      .filter(
                        (option) => option.target === shown.seat && typeof option.card === "string",
                      )
                      .map((option) => [
                        option.card as string,
                        {
                          label: labelOf(option),
                          onPress: () => {
                            if (asked) onDecide(asked.id, option.id);
                          },
                        },
                      ]),
                  )
                }
              />
            </>
          )}
        </section>
        <section aria-label="Supply" className={styles.supply}>
          {view.supply.map((card) => (
            <div key={card.instance} className={styles.supplyCard} data-tags="low">
              <ZoomCard
                cardId={card.cardId}
                instance={card.instance}
                width={widths.supply}
                actionLabel={options.get(card.instance)?.label}
                actionTag={options.get(card.instance)?.tag}
                onPress={
                  options.has(card.instance)
                    ? () => {
                        decide(card.instance);
                      }
                    : undefined
                }
              />
              {supplyInfluenceText(card.cardId) === null ? null : (
                <p className={styles.influenceEffect}>{supplyInfluenceText(card.cardId)}</p>
              )}
            </div>
          ))}
          <div className={styles.piles}>
            <span data-pile="deck" aria-label={`Deck ${String(view.deck)} cards`}>
              <ZoomCard
                cardId={view.deckTop?.cardId ?? DECK_BACK}
                width={Math.min(56, Math.round(widths.supply * 0.7))}
              />
              <span>Deck {view.deck}</span>
            </span>
            <span data-pile="discard" aria-label={`Discard ${String(view.discardCount)} cards`}>
              {view.discard.length > 0 ? (
                <PublicDiscard
                  cards={view.discard}
                  width={Math.min(56, Math.round(widths.supply * 0.7))}
                />
              ) : (
                <Card cardId={DECK_BACK} width={Math.min(56, Math.round(widths.supply * 0.7))} />
              )}
              <span>Discard {view.discardCount}</span>
            </span>
          </div>
        </section>
      </div>
      {view.influencesInGame.length > 0 && (
        <InfluencesInGame
          names={view.influencesInGame}
          over={
            view.result !== null
              ? "result"
              : asked !== null && DIALOG_KINDS.has(asked.kind)
                ? asked.id
                : null
          }
        />
      )}
      <section aria-label="Opponents" className={styles.opponents}>
        {me &&
          (targetOptions.has(me.seat) ||
            flip?.offered.has(me.seat) ||
            exchangeOptions.has(me.seat)) && (
            <div
              className={styles.opponent}
              data-targeted=""
              data-flip={flip === null ? undefined : ""}
            >
              {flip === null && <span>{me.name} (you)</span>}
              {targetOptions.has(me.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  onClick={() => {
                    const option = targetOptions.get(me.seat);
                    if (asked && option) onDecide(asked.id, option.id);
                  }}
                >
                  {labelOf(targetOptions.get(me.seat))}
                </button>
              )}
              {stationButton(me)}
              {exchangeOptions.has(me.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  onClick={() => {
                    const option = exchangeOptions.get(me.seat);
                    if (asked && option) onDecide(asked.id, option.id);
                  }}
                >
                  {labelOf(exchangeOptions.get(me.seat))}
                </button>
              )}
            </div>
          )}
        {opponents.map((player) => (
          <div
            key={player.seat}
            className={styles.opponent}
            data-targeted={
              targetOptions.has(player.seat) ||
              candidateSeats.has(player.seat) ||
              flip?.offered.has(player.seat) ||
              exchangeOptions.has(player.seat)
                ? ""
                : undefined
            }
            data-flip={flip?.offered.has(player.seat) ? "" : undefined}
          >
            <Counters player={player} targets={view.targets} />
            {targetOptions.has(player.seat) && (
              <button
                type="button"
                className={styles.option}
                onClick={() => {
                  const option = targetOptions.get(player.seat);
                  if (asked && option) onDecide(asked.id, option.id);
                }}
              >
                {labelOf(targetOptions.get(player.seat))}
              </button>
            )}
            {stationButton(player)}
            {exchangeOptions.has(player.seat) && (
              <button
                type="button"
                className={styles.option}
                onClick={() => {
                  const option = exchangeOptions.get(player.seat);
                  if (asked && option) onDecide(asked.id, option.id);
                }}
              >
                {labelOf(exchangeOptions.get(player.seat))}
              </button>
            )}
            <button
              type="button"
              className={styles.preview}
              aria-label={`View ${player.name}'s Base`}
              onClick={() => {
                setFocus({ decision: asked?.id, seat: player.seat });
              }}
            >
              <BaseView base={player.base} small />
            </button>
          </div>
        ))}
      </section>
      <Log lines={log} events={history} players={view.players} />
    </section>
  );
}
