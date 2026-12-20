// The table as pictures (architecture, Screens): opponents rail, Supply with
// the Deck and Discard counts, the Base area, the log, the decision bar, your
// hand and your counters. It draws `view` and holds no rules. The elements are
// in tab order, the grid places them: decision, hand, Base, Supply, opponents,
// log. The phone table has the players strip after the hand, and Menu and the tab
// bar after the log.

import type { GameView } from "../../protocol/messages.ts";
import { useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { Card, DECK_BACK } from "../cards/Card.tsx";
import { supplyInfluenceText } from "../cards.ts";
import { ZoomCard } from "../cards/Zoom.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { isPhone, useForFingers, useViewportClass } from "../viewport.ts";
import { BaseView } from "./BaseView.tsx";
import { BUILD, BuildBar, useBuild, type Build } from "./build/Build.tsx";
import { cardOptions, optionCard, strandedOptions, yourDecision } from "./card-options.ts";
import { Counters, PlayerChip } from "./Counters.tsx";
import {
  ChoiceDialog,
  DIALOG_KINDS,
  MAIN_ACTION,
  MainActionBoxes,
  boxCards,
} from "./Decisions.tsx";
import { Hand, useCardWidths, type HandAction } from "./Hand.tsx";
import { Log, type LogEvent } from "./Log.tsx";
import { useCardMotion } from "./motion.ts";
import { PaneTabs, panelProps, usePane } from "./Panes.tsx";
import { panesWithOptions, type Pane } from "./panes.ts";
import edges from "../styles/cut-edge.module.css";
import dialogs from "../styles/dialog.module.css";
import styles from "./PictureTable.module.css";

interface PictureTableProps {
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
  readonly history?: readonly LogEvent[];
  /** The events of the latest update only: they decide which cards move. */
  readonly events?: readonly LogEvent[];
  readonly onDecide: (decision: string, option: string) => void;
  /** What the last tab of the phone table shows. A larger table does not draw it. */
  readonly menu?: ReactNode;
  /** The way out of a game that is over, for the decision bar of the phone table. */
  readonly onLobby?: () => void;
}

type Asked = NonNullable<ReturnType<typeof yourDecision>>;
type Option = Asked["options"][number];
function optionSeats(option: Option): readonly number[] {
  return Array.isArray(option.seats) ? (option.seats as number[]) : [];
}

interface DecisionProps extends Pick<PictureTableProps, "view" | "onDecide" | "onLobby"> {
  /** Your Build decision, when that is what is pending. */
  readonly build: Build | null;
  readonly selectedStations: ReadonlySet<number>;
}

function Decision({ view, build, onDecide, onLobby, selectedStations }: DecisionProps) {
  const { pending } = view;
  const yours = yourDecision(view) !== null;
  let body;
  if (pending === null) {
    body = (
      <>
        <p role="status">{view.result === null ? "Nothing is pending." : "The game is over."}</p>
        {onLobby && (
          <button type="button" className={styles.option} onClick={onLobby}>
            Back to lobby
          </button>
        )}
      </>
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
              {option.label}
            </button>
          </li>
        ))}
      </ul>
    );
    const dialog = DIALOG_KINDS.has(pending.kind);
    const lead = (
      <>
        You decide: <span data-decision-kind>{pending.kind}</span>
      </>
    );
    body =
      build !== null ? (
        <BuildBar build={build} lead={lead} onDecide={onDecide} />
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
          ) : pending.kind === "flip" ? (
            <button
              type="button"
              className={styles.option}
              disabled={
                !pending.options.some(
                  (option) =>
                    optionSeats(option).length === selectedStations.size &&
                    optionSeats(option).every((seat) => selectedStations.has(seat)),
                )
              }
              onClick={() => {
                const option = pending.options.find(
                  (candidate) =>
                    optionSeats(candidate).length === selectedStations.size &&
                    optionSeats(candidate).every((seat) => selectedStations.has(seat)),
                );
                if (option) onDecide(pending.id, option.id);
              }}
            >
              Confirm Stations
            </button>
          ) : (
            optionButtons
          )}
        </>
      );
  } else {
    const who = view.players.find((player) => player.seat === pending.seat)?.name;
    body = (
      <p role="status">
        {who ?? `Seat ${String(pending.seat + 1)}`} decides: {pending.kind}
      </p>
    );
  }
  return (
    <section
      aria-label={yours ? "Your decision" : "Decision"}
      className={styles.decision}
      data-kind={pending?.kind}
      data-asks={pending !== null && "id" in pending ? pending.id : undefined}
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
    <div className={`${dialogs.backdrop} ${styles.discardBackdrop}`}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className={`${dialogs.dialog} ${styles.discardDialog}`}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <h2 id={title}>Discard pile</h2>
        <button type="button" className={dialogs.close} onClick={onClose}>
          Close
        </button>
        <div className={`${dialogs.scroll} ${styles.discardCards}`}>
          {cards.map((card) => (
            <ZoomCard key={card.instance} cardId={card.cardId} width={90} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PictureTable({
  view,
  log,
  history = [],
  events = NO_EVENTS,
  onDecide,
  menu,
  onLobby,
}: PictureTableProps) {
  const root = useRef<HTMLElement>(null);
  const widths = useCardWidths();
  useCardMotion(root, events);
  const viewport = useViewportClass();
  const paned = isPhone(viewport);
  // A pile is smaller than a Supply card where a finger does not have to hit it.
  const pileWidth = useForFingers() ? widths.supply : Math.min(56, Math.round(widths.supply * 0.7));
  const [pane, setPane] = usePane(view);
  const id = useId();
  const panel = (name: Pane) => panelProps(id, name, paned ? pane : undefined);
  const [pileOpen, setPileOpen] = useState(false);
  if (pileOpen && view.discard.length === 0) setPileOpen(false);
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
  const yourCounters = me && (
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
  );
  const playerId = (seat: number) => `${id}player-${String(seat)}`;
  const openPlayer = (seat: number) => {
    // A pane out of view has no boxes: show it before scrolling it.
    flushSync(() => {
      setPane("players");
    });
    const opened = document.getElementById(playerId(seat));
    const list = opened?.parentElement;
    const first = list?.firstElementChild;
    if (!opened || !list || !(first instanceof HTMLElement)) return;
    list.scrollTop = opened.offsetTop - first.offsetTop;
    opened.focus({ preventScroll: true });
  };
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
  const flipOptions = asked?.kind === "flip" ? asked.options : [];
  const stationSeats = new Set(flipOptions.flatMap(optionSeats));
  const singleStation =
    flipOptions.length > 0 && flipOptions.every((option) => optionSeats(option).length === 1);
  const twoStations =
    flipOptions.length > 0 && flipOptions.every((option) => optionSeats(option).length === 2);
  const moduleOptions = asked?.kind === "steal_module" ? asked.options : [];
  const candidateSeats = new Set(
    moduleOptions
      .map((option) => option.target)
      .filter((seat): seat is number => typeof seat === "number"),
  );
  const offered = (seat: number) =>
    targetOptions.has(seat) || stationSeats.has(seat) || exchangeOptions.has(seat);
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
  const stationPress = (seat: number) => {
    if (singleStation) {
      const option = flipOptions.find(
        (candidate) => optionSeats(candidate).length === 1 && optionSeats(candidate)[0] === seat,
      );
      if (option && asked) onDecide(asked.id, option.id);
      return;
    }
    setSelection(() => {
      const next = new Set(selectedStations);
      if (next.has(seat)) next.delete(seat);
      else if (!twoStations || next.size < 2) next.add(seat);
      return { decision: asked?.id, seats: next };
    });
  };
  const stationLabel = (seat: number) =>
    singleStation
      ? flipOptions.find(
          (option) => optionSeats(option).length === 1 && optionSeats(option)[0] === seat,
        )?.label
      : `Player ${String(seat + 1)}'s Station`;
  const decide = (card: string) => {
    const option = options.get(card);
    if (option !== undefined) onDecide(option.decision, option.option);
  };
  // A Module is placed on your own Base: picking one brings it back into focus.
  const build = useBuild(view, asked?.kind === BUILD ? asked : null, () => {
    setFocus({ decision: asked?.id, seat: null });
    setPane("base");
  });
  const handActions =
    build?.modules ??
    new Map(
      [...options].map(([card, { label }]): [string, HandAction] => [
        card,
        {
          label,
          onPress: () => {
            decide(card);
          },
        },
      ]),
    );
  return (
    <section
      ref={root}
      aria-label="Table"
      className={styles.table}
      data-layout="picture"
      data-viewport={viewport}
      data-pane={paned ? pane : undefined}
    >
      <Decision
        view={view}
        build={build}
        onDecide={onDecide}
        onLobby={paned ? onLobby : undefined}
        selectedStations={selectedStations}
      />
      <div className={styles.mine}>
        <Hand cards={view.hand} actions={handActions} cardWidth={widths.hand} />
        {yourCounters && !paned && <div className={styles.you}>{yourCounters}</div>}
      </div>
      {paned && (
        <section aria-label="Progress" className={styles.strip}>
          {[...(me ? [me] : []), ...opponents].map((player) => (
            <PlayerChip
              key={player.seat}
              player={player}
              targets={view.targets}
              you={player === me}
              onOpen={() => {
                openPlayer(player.seat);
              }}
            />
          ))}
        </section>
      )}
      <div className={styles.board} data-board="">
        <div {...panel("base")}>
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
                          (option) =>
                            option.target === shown.seat && typeof option.card === "string",
                        )
                        .map((option) => [
                          option.card as string,
                          {
                            label: option.label,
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
        </div>
        <div {...panel("supply")}>
          <section aria-label="Supply" className={`${edges.cutEdge} ${styles.supply}`}>
            {view.supply.map((card) => (
              <div key={card.instance} className={styles.supplyCard}>
                <ZoomCard
                  cardId={card.cardId}
                  instance={card.instance}
                  width={widths.supply}
                  actionLabel={options.get(card.instance)?.label}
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
                <ZoomCard cardId={view.deckTop?.cardId ?? DECK_BACK} width={pileWidth} />
                <span>Deck {view.deck}</span>
              </span>
              <span data-pile="discard" aria-label={`Discard ${String(view.discardCount)} cards`}>
                {view.discard.length > 0 ? (
                  <ZoomCard
                    cardId={view.discard.at(-1)?.cardId ?? DECK_BACK}
                    width={pileWidth}
                    pressLabel="View Discard pile"
                    onPress={() => {
                      setPileOpen(true);
                    }}
                  />
                ) : (
                  <Card cardId={DECK_BACK} width={pileWidth} />
                )}
                <span>Discard {view.discardCount}</span>
              </span>
            </div>
          </section>
        </div>
      </div>
      {/* Beside the panes: it stays open when a decision moves them. */}
      {pileOpen && (
        <DiscardDialog
          cards={view.discard}
          onClose={() => {
            setPileOpen(false);
          }}
        />
      )}
      <div {...panel("players")}>
        <section
          aria-label="Opponents"
          className={
            viewport === "medium" ? `${edges.cutEdge} ${styles.opponents}` : styles.opponents
          }
        >
          {me && (paned || offered(me.seat)) && (
            <div
              id={playerId(me.seat)}
              tabIndex={paned ? -1 : undefined}
              className={styles.opponent}
              data-targeted={offered(me.seat) ? "" : undefined}
            >
              {paned ? (
                yourCounters
              ) : (
                <p className={styles.self}>
                  <span>{me.name}</span> (you)
                </p>
              )}
              {targetOptions.has(me.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  onClick={() => {
                    const option = targetOptions.get(me.seat);
                    if (asked && option) onDecide(asked.id, option.id);
                  }}
                >
                  {targetOptions.get(me.seat)?.label}
                </button>
              )}
              {stationSeats.has(me.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  aria-pressed={selectedStations.has(me.seat)}
                  onClick={() => {
                    stationPress(me.seat);
                  }}
                >
                  {stationLabel(me.seat)}
                </button>
              )}
              {exchangeOptions.has(me.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  onClick={() => {
                    const option = exchangeOptions.get(me.seat);
                    if (asked && option) onDecide(asked.id, option.id);
                  }}
                >
                  {exchangeOptions.get(me.seat)?.label}
                </button>
              )}
            </div>
          )}
          {opponents.map((player) => (
            <div
              key={player.seat}
              id={playerId(player.seat)}
              tabIndex={paned ? -1 : undefined}
              className={styles.opponent}
              data-targeted={
                offered(player.seat) || candidateSeats.has(player.seat) ? "" : undefined
              }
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
                  {targetOptions.get(player.seat)?.label}
                </button>
              )}
              {stationSeats.has(player.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  aria-pressed={selectedStations.has(player.seat)}
                  onClick={() => {
                    stationPress(player.seat);
                  }}
                >
                  {stationLabel(player.seat)}
                </button>
              )}
              {exchangeOptions.has(player.seat) && (
                <button
                  type="button"
                  className={styles.option}
                  onClick={() => {
                    const option = exchangeOptions.get(player.seat);
                    if (asked && option) onDecide(asked.id, option.id);
                  }}
                >
                  {exchangeOptions.get(player.seat)?.label}
                </button>
              )}
              <button
                type="button"
                className={styles.preview}
                aria-label={`View ${player.name}'s Base`}
                onClick={() => {
                  setFocus({ decision: asked?.id, seat: player.seat });
                  setPane("base");
                }}
              >
                <BaseView base={player.base} small />
              </button>
            </div>
          ))}
        </section>
      </div>
      <Log panel={panel("log")} lines={log} events={history} players={view.players}>
        {view.influencesInGame.length > 0 && (
          <section
            aria-label="Influences in this game"
            className={`${edges.cutEdge} ${styles.influences}`}
          >
            <h3 className={styles.heading}>Influences in this game</h3>
            <ul>
              {view.influencesInGame.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </section>
        )}
      </Log>
      {paned && (
        <>
          <div {...panel("menu")}>
            <section aria-label="Menu" className={styles.menu}>
              {menu}
            </section>
          </div>
          <PaneTabs
            id={id}
            pane={pane}
            marked={panesWithOptions(view)}
            onPane={setPane}
            rail={viewport === "short"}
          />
        </>
      )}
    </section>
  );
}
