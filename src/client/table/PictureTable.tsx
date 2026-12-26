// The table as pictures (architecture, Screens): opponents rail, Supply with
// the Deck and Discard counts, the Base area, the log, the decision bar, your
// hand and your counters. It draws `view` and holds no rules. The elements are
// in tab order, the grid places them: decision, hand, Base, Supply, opponents,
// log.

import type { GameView } from "../../protocol/messages.ts";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { influenceId } from "../cards.ts";
import { AsksYou, useReading } from "../cards/reading.ts";
import { BaseView } from "./BaseView.tsx";
import { BUILD, BuildBar, useBuild, type Build } from "./build/Build.tsx";
import { cardOptions, optionCard, strandedOptions, yourDecision } from "./card-options.ts";
import { GoToAnswers, showBase, useColumn } from "./Column.tsx";
import { Counters } from "./Counters.tsx";
import {
  ChoiceDialog,
  DIALOG_KINDS,
  MAIN_ACTION,
  MainActionBoxes,
  ShowChoices,
  boxCards,
} from "./Decisions.tsx";
import {
  FlipButtons,
  PanelButton,
  StationButton,
  flipAsks,
  flipOf,
  type Flip,
} from "./flip/Flip.tsx";
import { Goal } from "./Goal.tsx";
import { Hand, type HandAction } from "./Hand.tsx";
import { Log, ZoomDialog, type LogEvent } from "./Log.tsx";
import { useCardMotion } from "./motion.ts";
import {
  BASE,
  BASE_CARD_WIDTH,
  COARSE,
  HAND,
  HAND_CARD_WIDTH,
  HAND_ORDINARY,
  STACKED,
  TEXT,
  useSize,
} from "./sizing.ts";
import { Supply } from "./Supply.tsx";
import { ofKind, waitingLine, withNames } from "../words/decisions.ts";
import styles from "./PictureTable.module.css";

interface PictureTableProps {
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
  readonly history?: readonly LogEvent[];
  /** The events of the latest update only: they decide which cards move. */
  readonly events?: readonly LogEvent[];
  /** The place in `log` of the first event after your last choice. */
  readonly sinceChoice?: number | null;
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

/** The bar's words for you. With no option on the table they point at the bar's own buttons. */
function instruction(kind: string, onTable: boolean): readonly [ask: string, where?: string] {
  const [ask, where] = ofKind(INSTRUCTIONS, kind) ?? ["Choose an option."];
  if (where === undefined) return [ask];
  return [ask, onTable ? where : "Choose here."];
}

/**
 * A decision that a dialog answers can be set aside to look at the table: null before that, "hidden",
 * and "shown" once the dialog is open again.
 */
type Aside = "hidden" | "shown" | null;

interface DecisionProps extends Pick<PictureTableProps, "view" | "history" | "onDecide"> {
  /** Your Build decision, when that is what is pending. */
  readonly build: Build | null;
  /** Your Flip, when that is what is pending, and the seats whose Stations you chose. */
  readonly flip: Flip | null;
  readonly selectedStations: ReadonlySet<number>;
  readonly aside: Aside;
  readonly onAside: (aside: Aside) => void;
  /** In the column: the way to the answers that are on the table. */
  readonly go: ReactNode;
}

function Decision({
  view,
  history,
  build,
  flip,
  onDecide,
  selectedStations,
  aside,
  onAside,
  go,
}: DecisionProps) {
  const { pending } = view;
  const yours = yourDecision(view) !== null;
  const watching = view.you === null;
  let body;
  if (pending === null) {
    const idle = watching ? "Watching." : "Nothing is pending.";
    body = <p role="status">{view.result === null ? idle : "The game is over."}</p>;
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
    const [ask, where] =
      flip === null
        ? instruction(pending.kind, inBar.length < pending.options.length)
        : flipAsks(flip, selectedStations);
    const lead = (
      <span data-decision-kind={pending.kind}>
        <strong>{ask}</strong>
        {where !== undefined && ` ${where}`}
      </span>
    );
    body =
      build !== null ? (
        <BuildBar build={build} onDecide={onDecide} />
      ) : (
        <>
          <p>{lead}</p>
          {dialog && aside === "hidden" ? (
            <ul className={styles.options}>
              <li>
                <ShowChoices
                  className={styles.option}
                  onShow={() => {
                    onAside("shown");
                  }}
                />
              </li>
            </ul>
          ) : dialog ? (
            <ChoiceDialog
              key={pending.kind}
              view={view}
              pending={pending}
              onDecide={onDecide}
              history={history}
              reopened={aside === "shown"}
              onHide={() => {
                onAside("hidden");
              }}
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
    body = (
      <p role="status">
        {watching && "Watching · "}
        {line}.
      </p>
    );
  }
  return (
    <section
      aria-label={yours ? "Your decision" : "Decision"}
      className={styles.decision}
      data-kind={pending?.kind}
      data-yours={yours ? "" : undefined}
    >
      {body}
      {go}
    </section>
  );
}

const NO_EVENTS: readonly LogEvent[] = [];

/** The Influences of the game by name. A name opens its card to read, which answers nothing. */
function InfluencesInGame({ names }: { readonly names: readonly string[] }) {
  const [reading, setReading] = useReading<string>();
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
  sinceChoice = null,
  onDecide,
}: PictureTableProps) {
  const root = useRef<HTMLElement>(null);
  const handCardWidth = useSize(HAND, HAND_ORDINARY, HAND_CARD_WIDTH);
  const text = useSize(TEXT, 1, 1);
  const widest = useSize(BASE, BASE_CARD_WIDTH, BASE_CARD_WIDTH);
  const coarse = useSize(COARSE, false, false);
  const column = useColumn(root);
  useCardMotion(root, events);
  const [focus, setFocus] = useState<{ during: string | undefined; seat: number | null }>({
    during: undefined,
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
  // Whatever else is asked, or nothing, ends it: the next dialog opens by itself.
  const askedId = view.result === null ? asked?.id : undefined;
  const [aside, setAside] = useState<{ during: string | undefined; is: Aside }>({
    during: askedId,
    is: null,
  });
  if (aside.during !== askedId) setAside({ during: askedId, is: null });
  // A target or a Station to exchange is a button on its player's panel.
  const panelOptions = new Map<number, Option>();
  if (asked?.kind === "target" || asked?.kind === "exchange_station") {
    for (const option of asked.options) {
      if (typeof option.target === "number") panelOptions.set(option.target, option);
    }
  }
  const flip = flipOf(view, asked);
  const moduleOptions = asked?.kind === "steal_module" ? asked.options : [];
  const candidateSeats = new Set(
    moduleOptions
      .map((option) => option.target)
      .filter((seat): seat is number => typeof seat === "number"),
  );
  const firstCandidate = view.players.find((player) => candidateSeats.has(player.seat))?.seat;
  const selectedStations = selection.decision === asked?.id ? selection.seats : new Set<number>();
  // The Base you press stays until your next decision. A watcher has none, and is not told the id of
  // the one that is open: it is over once somebody else decides, something else, or after an event.
  const during =
    view.you === null
      ? [view.pending?.seat, view.pending?.kind, history.length].join(" ")
      : asked?.id;
  const focusedSeat = focus.during === during ? focus.seat : null;
  const effectiveFocus = focusedSeat ?? firstCandidate;
  const seated = (seat: number | undefined) => view.players.find((player) => player.seat === seat);
  // A watcher has no Base of their own: theirs is the Base of the player who decides.
  const shown =
    seated(effectiveFocus) ??
    me ??
    seated(view.pending?.seat) ??
    seated(view.turn.seat) ??
    view.players.at(0);
  const viewing = view.you !== null && shown?.seat !== view.you;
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
    flip?.offered.has(player.seat) !== true ? null : (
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
  /** What the panel of this player answers, or null. */
  const answerOn = (player: GameView["players"][number]) => {
    const option = panelOptions.get(player.seat);
    if (asked === null || option === undefined) return stationButton(player);
    return (
      <PanelButton
        view={view}
        option={option}
        yours={player.seat === view.you}
        onPress={() => {
          onDecide(asked.id, option.id);
        }}
      />
    );
  };
  const answers = flip === null ? "player" : "station";
  const mineAnswers = me === undefined ? null : answerOn(me);
  // Stacked, your own button has its place under your counters, not among the opponents.
  const stacked = useSize(STACKED, false, false);
  const decide = (card: string) => {
    const option = options.get(card);
    if (option !== undefined) onDecide(option.decision, option.option);
  };
  // A Module is placed on your own Base: picking one brings it back into focus.
  const away = shown?.seat !== view.you;
  const onPick = () => {
    setFocus({ during, seat: null });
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
  /** Some answer is on the table and not in the bar. A Module that is picked shows its places. */
  const onTable =
    options.size + panelOptions.size + moduleOptions.length > 0 ||
    flip !== null ||
    (build !== null && build.name === null && build.modules.size > 0);
  const again = aside.is === "shown" ? " again" : "";
  const asks = view.result !== null ? "result" : asked === null ? null : asked.id + again;
  const table = (
    <section
      ref={root}
      aria-label="Table"
      className={styles.table}
      data-layout="picture"
      // For the style sheets, also those of the buttons beside the table.
      data-coarse={coarse ? "" : undefined}
      data-column={column ? "" : undefined}
      style={{ "--text": text } as CSSProperties}
    >
      <Decision
        view={view}
        history={history}
        build={build}
        flip={flip}
        onDecide={onDecide}
        selectedStations={selectedStations}
        aside={aside.is}
        onAside={(is) => {
          // The dialog keeps the callback it opened with, so this names no decision.
          setAside((last) => ({ ...last, is }));
        }}
        go={
          column && onTable && asked !== null ? (
            <GoToAnswers
              kind={asked.kind}
              table={root}
              onGo={() => {
                // Your own Base, or that of somebody else, may have nothing to steal.
                const { seat } = shown ?? {};
                if (seat !== undefined && moduleOptions.length > 0 && !candidateSeats.has(seat))
                  setFocus({ during, seat: firstCandidate ?? null });
              }}
            />
          ) : null
        }
      />
      <div className={styles.mine}>
        <Hand
          cards={view.hand}
          actions={handActions}
          cardWidth={handCardWidth}
          text={text}
          wraps={column}
        />
        {me === undefined ? null : (
          <div className={styles.you}>
            <Counters
              player={me}
              targets={view.targets}
              label={`${me.name} (you)`}
              deciding={view.pending?.seat === me.seat}
              influenceCount={
                view.config.influences
                  ? view.hand.filter(
                      (card) => card.cardId.startsWith("inf-") || card.cardId.startsWith("ks-inf-"),
                    ).length
                  : undefined
              }
            />
            {stacked && mineAnswers}
          </div>
        )}
      </div>
      <div className={styles.board}>
        <section aria-label="Base" className={styles.base} data-other={viewing ? "" : undefined}>
          {shown === undefined ? null : (
            <>
              <BaseView
                base={shown.base}
                widest={widest}
                scrolls={column}
                heading={
                  <>
                    <div className={styles.whose}>
                      {viewing && <span>Viewing</span>}
                      <h3 className={styles.heading}>
                        {shown.seat === view.you ? "Your Base" : `${shown.name}'s Base`}
                      </h3>
                    </div>
                    {viewing && (
                      <button
                        type="button"
                        className={styles.away}
                        onClick={() => {
                          setFocus({ during, seat: view.you });
                          // This button goes, and with it the focus.
                          if (column) showBase(root);
                        }}
                      >
                        <span aria-hidden="true">← </span>Your Base
                      </button>
                    )}
                  </>
                }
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
        <Supply view={view} options={options} onPick={decide} />
      </div>
      <section aria-label="Opponents" className={styles.opponents}>
        {!stacked && mineAnswers !== null && (
          <div className={styles.opponent} data-targeted="" data-answers={answers}>
            {mineAnswers}
          </div>
        )}
        {opponents.map((player) => {
          const answer = answerOn(player);
          return (
            <div
              key={player.seat}
              className={styles.opponent}
              data-targeted={answer !== null || candidateSeats.has(player.seat) ? "" : undefined}
              data-answers={answer === null ? undefined : answers}
            >
              <Counters
                player={player}
                targets={view.targets}
                deciding={view.pending?.seat === player.seat}
              />
              {answer}
              <button
                type="button"
                className={styles.preview}
                aria-label={`View ${player.name}'s Base`}
                onClick={() => {
                  setFocus({ during, seat: player.seat });
                  if (column) showBase(root);
                }}
              >
                <BaseView base={player.base} small />
              </button>
            </div>
          );
        })}
      </section>
      <div className={styles.beside}>
        <div className={styles.facts}>
          <Goal view={view} />
          {view.influencesInGame.length > 0 && <InfluencesInGame names={view.influencesInGame} />}
        </div>
        <Log
          lines={log}
          events={history}
          players={view.players}
          you={view.you}
          sinceChoice={sinceChoice}
        />
      </div>
    </section>
  );
  return <AsksYou value={asks}>{table}</AsksYou>;
}
