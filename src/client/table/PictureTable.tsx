// The table as pictures (architecture, Screens): opponents rail, Supply with
// the Deck and Discard counts, the Base area, the log, the decision bar, your
// hand and your counters. It draws `view` and holds no rules. The elements are
// in tab order, the grid places them: decision, hand, Base, Supply, opponents,
// log.

import type { GameView } from "../../protocol/messages.ts";
import { useContext, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { influenceId } from "../cards.ts";
import { ownInfluences } from "../words/goal.ts";
import { AsksYou } from "../cards/reading.ts";
import { BaseView } from "./BaseView.tsx";
import { BUILD, BuildBar, useBuild, type Build } from "./build/Build.tsx";
import { cardOptions, carriedOffers, yourDecision, type Option } from "./card-options.ts";
import { GoToAnswers, showBase, useColumn } from "./Column.tsx";
import { Counters } from "./Counters.tsx";
import {
  ChoiceDialog,
  DIALOG_KINDS,
  MAIN_ACTION,
  MainActionBoxes,
  ShowChoices,
  showBoxes,
} from "./Decisions.tsx";
import { FlipButtons, PanelButton, StationButton, flipHint } from "./flip/Flip.tsx";
import { flipOf, StationsContext, type Flip } from "./flip/selection.ts";
import { Goal } from "./Goal.tsx";
import { Hand, type HandAction } from "./Hand.tsx";
import { Log, useCardReader, type LogEvent } from "./Log.tsx";
import { useCardMotion } from "./motion.ts";
import { CAST } from "../moments/cast.ts";
import { useMoments } from "../moments/stage.ts";
import { useSceneBase } from "../scene/news.ts";
import { VOICES } from "../moments/voices.ts";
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
import { decisionTitle, ofKind, statusLine, withNames } from "../words/decisions.ts";
import { headline } from "../words/result.ts";
import { roundLine } from "../words/round.ts";
import styles from "./PictureTable.module.css";

interface PictureTableProps {
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
  readonly history?: readonly LogEvent[];
  /** The news of the latest update only: it decides which cards move and which moments show. */
  readonly events?: readonly LogEvent[];
  /** The place in `log` of the first event after your last choice. */
  readonly sinceChoice?: number | null;
  /** How many older events were let go. */
  readonly dropped?: number;
  readonly onDecide: (decision: string, option: string) => void;
}

/** Where to click, for the kinds that a card or a player's panel answers. */
const WHERE: Readonly<Record<string, string>> = {
  agent: "Click a glowing card in your hand.",
  draft: "Click a glowing card in Supply.",
  discard: "Click a glowing card in your hand.",
  resell: "Click a glowing card in Supply.",
  target: "Use the highlighted player panels.",
  steal_module: "Click a glowing Module on an opponent's Base.",
  exchange_station: "Use the highlighted player panels.",
};

/**
 * A decision that a dialog answers can be set aside to look at the table: null before that, "hidden",
 * and "shown" once the dialog is open again.
 */
type Aside = "hidden" | "shown" | null;

interface DecisionProps extends Pick<PictureTableProps, "view" | "history" | "onDecide"> {
  /** Your options that no card or player on the table carries: buttons in the bar. */
  readonly inBar: readonly Option[];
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
  inBar,
  build,
  flip,
  onDecide,
  selectedStations,
  aside,
  onAside,
  go,
}: DecisionProps) {
  const { pending } = view;
  const asked = yourDecision(view);
  const watching = view.you === null;
  let body;
  if (view.result !== null) {
    body = <p role="status">{headline(view, view.result)}</p>;
  } else if (asked === null) {
    body = (
      <p role="status">
        {watching && "Watching · "}
        {statusLine(view)}.
      </p>
    );
  } else if (build !== null) {
    body = <BuildBar build={build} onDecide={onDecide} />;
  } else {
    const { id, kind, options } = asked;
    // With no answer on the table the words point at the buttons here.
    const place = ofKind(WHERE, kind);
    let hint = flip === null ? undefined : flipHint(flip, selectedStations);
    if (place !== undefined) hint = inBar.length < options.length ? place : "Choose here.";
    let answers;
    if (DIALOG_KINDS.has(kind)) {
      answers =
        aside === "hidden" ? (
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
        ) : (
          <ChoiceDialog
            key={kind}
            view={view}
            pending={asked}
            onDecide={onDecide}
            history={history}
            reopened={aside === "shown"}
            onHide={() => {
              onAside("hidden");
            }}
          />
        );
    } else if (kind === MAIN_ACTION) {
      answers = <MainActionBoxes view={view} pending={asked} onDecide={onDecide} />;
    } else if (flip !== null) {
      answers = (
        <FlipButtons view={view} flip={flip} chosen={selectedStations} onDecide={onDecide} />
      );
    } else if (inBar.length > 0) {
      answers = (
        <ul className={styles.options}>
          {inBar.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                className={styles.option}
                onClick={() => {
                  onDecide(id, option.id);
                }}
              >
                {withNames(option.label, view.players)}
              </button>
            </li>
          ))}
        </ul>
      );
    }
    body = (
      <>
        <p>
          <span data-decision-kind={kind}>
            <strong>{decisionTitle(kind)}.</strong>
            {hint !== undefined && ` ${hint}`}
          </span>
        </p>
        {answers}
      </>
    );
  }
  return (
    <section
      aria-label={asked === null ? "Decision" : "Your decision"}
      data-decision=""
      className={styles.decision}
      data-kind={pending?.kind}
      data-yours={asked === null ? undefined : ""}
    >
      {body}
      {go}
    </section>
  );
}

const NO_EVENTS: readonly LogEvent[] = [];

/** The Influences of the game by name. A name opens its card to read, which answers nothing. */
function InfluencesInGame({ names }: { readonly names: readonly string[] }) {
  const { read, reader } = useCardReader();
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
                  <button type="button" aria-haspopup="dialog" onClick={read(cardId)}>
                    {name}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {reader}
    </>
  );
}

export function PictureTable({
  view,
  log,
  history = [],
  events = NO_EVENTS,
  sinceChoice = null,
  dropped = 0,
  onDecide,
}: PictureTableProps) {
  const root = useRef<HTMLElement>(null);
  const round = roundLine(view);
  const handCardWidth = useSize(HAND, HAND_ORDINARY, HAND_CARD_WIDTH);
  const text = useSize(TEXT, 1, 1);
  const widest = useSize(BASE, BASE_CARD_WIDTH, BASE_CARD_WIDTH);
  const coarse = useSize(COARSE, false, false);
  const column = useColumn(root);
  useCardMotion(root, events);
  useMoments(root, events, { cast: CAST, voices: VOICES, you: view.you });
  const [focus, setFocus] = useState<{ during: string | undefined; seat: number | null }>({
    during: undefined,
    seat: null,
  });
  const me = view.players.find((player) => player.seat === view.you);
  useSceneBase(root, me?.base.modules.length ?? 0);
  const opponents = view.players.filter((player) => player.seat !== view.you);
  const asked = yourDecision(view);
  const carried = asked === null ? [] : carriedOffers(view, asked);
  const inBar = asked?.options.filter((one) => carried.every(({ option }) => option !== one)) ?? [];
  const options = cardOptions(view, asked, carried);
  const [selectedStations, chooseStations] = useContext(StationsContext);
  // Whatever else is asked, or nothing, ends it: the next dialog opens by itself.
  const askedId = view.result === null ? asked?.id : undefined;
  const [aside, setAside] = useState<{ during: string | undefined; is: Aside }>({
    during: askedId,
    is: null,
  });
  if (aside.during !== askedId) setAside({ during: askedId, is: null });
  // A target or a Station to exchange is a button on its player's panel.
  const onPanels = asked?.kind === "target" || asked?.kind === "exchange_station";
  const panelOptions = new Map(
    (onPanels ? carried : []).map(({ player, option }) => [player?.seat, option]),
  );
  const flip = flipOf(view, asked);
  const moduleOptions = asked?.kind === "steal_module" ? carried : [];
  const candidateSeats = new Set(moduleOptions.map(({ player }) => player?.seat));
  const firstCandidate = view.players.find((player) => candidateSeats.has(player.seat))?.seat;
  // The Base you press stays until your next decision. A watcher has none, and is not told the id of
  // the one that is open: it is over once somebody else decides, something else, or after an event.
  const during =
    view.you === null
      ? [view.pending?.seat, view.pending?.kind, dropped + history.length].join(" ")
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
  const glowing = asked?.kind === MAIN_ACTION ? carried : moduleOptions;
  const highlighted = new Set(glowing.flatMap(({ card }) => card?.instance ?? []));
  const stationButton = (player: GameView["players"][number]) =>
    flip?.offered.has(player.seat) !== true ? null : (
      <StationButton
        view={view}
        flip={flip}
        chosen={selectedStations}
        player={player}
        onDecide={onDecide}
        onChoose={chooseStations}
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
        inBar={inBar}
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
              influenceCount={ownInfluences(view)}
            />
            {stacked && mineAnswers}
          </div>
        )}
      </div>
      <div className={styles.board}>
        <section
          aria-label="Base"
          className={styles.base}
          data-other={viewing ? "" : undefined}
          data-scene-base=""
        >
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
                onAsk={
                  asked?.kind === MAIN_ACTION
                    ? (card) => {
                        showBoxes(root.current, card);
                      }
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
                      .filter(({ player }) => player === shown)
                      .map(({ card, option }) => [
                        card?.instance ?? "",
                        {
                          label: withNames(option.label, view.players),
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
          {round !== null && (
            <p role="status" className={styles.round}>
              {round}
            </p>
          )}
          <Goal view={view} />
          {view.influencesInGame.length > 0 && <InfluencesInGame names={view.influencesInGame} />}
        </div>
        <Log
          lines={log}
          events={history}
          players={view.players}
          you={view.you}
          sinceChoice={sinceChoice}
          dropped={dropped}
        />
      </div>
    </section>
  );
  return <AsksYou value={asks}>{table}</AsksYou>;
}
