// The phone table (architecture, Phone table; docs/working/mobile-take2/concept.md).
// Four fixed parts: the seat tabs, the stage with one whole Base, the prompt
// and the hand, over the bar. It draws `view` and holds the interface state.
// A tap on a card opens the reader; Supply, the Discard, the Log and More open as
// sheets, and so does the result at the end.
// Only `CommitButton` sends: this file hands `sending` to it and to nothing
// else. A new decision moves the table by itself only at rest
// (concept, rule 6); otherwise the prompt pulses. Under a sheet or the reader
// the table's own buttons are held, and wait anew when it closes.
// A Build is placed on the stage: a Module picked in the reader shows its
// places on your Base, and the Build bar takes the room of the prompt and the
// hand, so the stage keeps its size. The selection is `useBuild`'s, as on the
// desktop.

import { useReducer, useRef, useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { Continuing, Leaving, Sending } from "../sending.ts";
import { BUILD, useBuild } from "../table/build/Build.tsx";
import type { LogEvent } from "../table/Log.tsx";
import { goalsNeeded, TWO_GOALS } from "../words/goal.ts";
import { roundLine } from "../words/round.ts";
import { endOf, useFocusOnGoingOn } from "../going-on.ts";
import { useArrival, useEnd } from "./arrival.ts";
import { BaseCanvas } from "./BaseCanvas.tsx";
import { BuildBar } from "./BuildBar.tsx";
import { ARM_MS, ArmContext, CommitContext, COVERED_MS } from "./commit.ts";
import { decisionModel } from "./decision-model.ts";
import { HandDock } from "./HandDock.tsx";
import { useLook } from "./look.ts";
import { NavBar } from "./NavBar.tsx";
import { SeatTabs, STAGE_ID, StageHeader } from "./Players.tsx";
import { Prompt } from "./Prompt.tsx";
import { Reader } from "./Reader.tsx";
import { TableSheets } from "./TableSheets.tsx";
import { initialUi, seatOrder, uiReducer, type Group, type SheetName } from "./ui.ts";
import { CAST } from "../moments/cast.ts";
import { useMoments } from "../moments/stage.ts";
import { useSceneBase } from "../scene/news.ts";
import { fancyOn } from "../moments/switches.ts";
import { useCardMotion } from "../table/motion.ts";
import { VOICES } from "../moments/voices.ts";
import styles from "./phone.module.css";

interface PhoneTableProps {
  /** The public id of the game. */
  readonly game: string;
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
  /** The events themselves, in the same order: a hand you looked at is among them. */
  readonly history?: readonly LogEvent[];
  /** What happened since the last update: it decides which sounds play. */
  readonly news?: readonly LogEvent[];
  readonly sending: Sending;
  /** The place in `log` of the first event after your last choice, or null. */
  readonly sinceChoice: number | null;
  /** How many older events were let go. */
  readonly dropped: number;
  readonly leaving: Leaving;
  readonly continuing: Continuing | null;
}

const NO_EVENTS: readonly LogEvent[] = [];
/** A sheet or the reader lies over the table: what happens under it is not drawn over it. */
const underSheet = () => document.querySelector('[aria-modal="true"]') !== null;

/** Nothing flies under a sheet either. */
const PHONE_MOTION = { flown: true, when: () => fancyOn() && !underSheet() };

export function PhoneTable({
  game,
  view,
  log,
  history = NO_EVENTS,
  news = NO_EVENTS,
  sending,
  sinceChoice,
  dropped,
  leaving,
  continuing,
}: PhoneTableProps) {
  const root = useRef<HTMLDivElement>(null);
  // Before the moments no card moved on the phone table: with the fancy visuals off none does.
  useCardMotion(root, news, PHONE_MOTION);
  useMoments(root, news, { cast: CAST, voices: VOICES, you: view.you, covered: underSheet });
  useSceneBase(
    root,
    view.players.find((player) => player.seat === view.you)?.base.modules.length ?? 0,
  );
  const order = seatOrder(view.players.length, view.you);
  const [ui, dispatch] = useReducer(uiReducer, view.you, initialUi);
  const sentBy = useRef<number | null>(null);
  const model = decisionModel(view);
  const openSheet = (sheet: SheetName | null) => {
    dispatch({ type: "sheet", sheet });
  };
  // The game went on after its end, or has ended again since: the result, and a card read from it,
  // are of the past. Closed while drawing, so that what comes next finds nothing over the table.
  const end = endOf(view);
  const [drawnEnd, setDrawnEnd] = useState(end);
  if (drawnEnd !== end) {
    setDrawnEnd(end);
    if (ui.sheet === "result") {
      dispatch({ type: "close-reader" });
      openSheet(null);
    }
  }
  const covered = ui.sheet !== null || ui.reader !== null;
  const { look, current, fresh } = useLook(history, dropped, covered, () => {
    dispatch({ type: "sheet", sheet: "seen", alone: true });
  });
  useEnd(end, covered || fresh, () => {
    dispatch({ type: "sheet", sheet: "result", alone: true });
  });
  // A hand you looked at comes first; the choice that follows it waits in the prompt.
  const pulse = useArrival(view, model, ui, fresh, sentBy, dispatch);
  useFocusOnGoingOn(end !== null, pulse);
  const picks = new Set(model.cards.keys());
  const round = roundLine(view);
  const shown = view.players[ui.shown] ?? view.players[order[0]];
  const mine = shown.seat === view.you;
  const onPick = () => {
    // A Module was picked in the reader: its places are on your Base.
    closeAll();
    if (view.you !== null) dispatch({ type: "show", seat: view.you });
  };
  const build = useBuild(view, model.asked?.kind === BUILD ? model.asked : null, onPick, !mine);
  const module = build?.selection.module ?? null;
  const [places, setPlaces] = useState({ least: 1, all: true });
  const place = order.indexOf(shown.seat);
  const offer = mine ? build?.offer : undefined;
  const zoomed = ui.camera.scale > places.least + 0.01;
  const show = (seat: number) => {
    dispatch({ type: "show", seat });
  };
  const reader = (group: Group) => (instance: string) => {
    dispatch({ type: "read", group, instance });
  };
  const closeAll = () => {
    dispatch({ type: "close-reader" });
    openSheet(null);
  };
  // The reader's buttons: those of a card that answers, in the group where such cards lie.
  const choices = (group: Group) => (instance: string) =>
    group.kind === model.where ? (model.cards.get(instance) ?? []) : [];
  // Steal a Module, while a Base with none to steal is in view.
  const goTo = model.seats.length > 0 && !model.seats.includes(shown.seat) ? model.seats[0] : null;
  // "Build this Module" on a Module of your hand that the engine lets you build.
  const steps = (instance: string) => {
    const pick = module === instance ? undefined : build?.modules.get(instance);
    return pick === undefined ? [] : [{ label: "Build this Module", onPress: pick.onPress }];
  };
  return (
    <CommitContext value={{ ...sending, sentBy }}>
      <div
        ref={root}
        className={styles.table}
        data-layout="phone"
        data-placing={module === null ? undefined : ""}
        onContextMenu={(event) => {
          event.preventDefault();
        }}
      >
        <SeatTabs
          view={view}
          order={order}
          shown={shown.seat}
          candidates={model.seats}
          onShow={show}
        />
        <section
          id={STAGE_ID}
          role="tabpanel"
          aria-label={mine ? "Your Base" : `${shown.name}’s Base`}
          className={styles.stage}
          data-scene-base=""
          data-mine={mine ? "" : undefined}
          data-zoomed={zoomed ? "" : undefined}
        >
          <StageHeader view={view} player={shown} />
          <BaseCanvas
            base={shown.base}
            camera={ui.camera}
            // While a Module is placed a sideways drag keeps your Base: it holds the places.
            ends={{
              before: offer === undefined && place > 0,
              after: offer === undefined && place < order.length - 1,
            }}
            glow={model.where === "base" ? picks : undefined}
            onCamera={(camera) => {
              dispatch({ type: "camera", camera });
            }}
            onTurn={(by) => {
              dispatch({ type: "turn", by, order });
            }}
            onRead={reader({ kind: "base", seat: shown.seat })}
            offer={offer}
            onPlaces={(least, all) => {
              setPlaces({ least, all });
            }}
          />
          {zoomed && (
            <button
              type="button"
              className={styles.fit}
              onClick={() => {
                dispatch({ type: "fit" });
              }}
            >
              Fit
            </button>
          )}
          <div className={styles.stageFoot}>
            {round !== null ? (
              <p role="status" className={styles.round}>
                {round}
              </p>
            ) : (
              goalsNeeded(view) === 2 &&
              end === null && <p className={styles.round}>To win: {TWO_GOALS}</p>
            )}
            <div className={styles.dots} aria-hidden="true">
              {order.map((seat) => (
                <i key={seat} data-on={seat === shown.seat ? "" : undefined} />
              ))}
            </div>
            {!mine && view.you !== null && (
              <button
                type="button"
                className={styles.yours}
                onClick={() => {
                  show(view.you ?? 0);
                }}
              >
                <span aria-hidden="true">↩ </span>Your Base
              </button>
            )}
          </div>
        </section>
        <ArmContext value={covered ? COVERED_MS : ARM_MS}>
          <Prompt
            view={view}
            log={log}
            // Under the Build bar it has no buttons: they are drawn new, and wait, when it is back.
            model={module === null ? model : { ...model, loose: [], opens: null }}
            pulse={pulse}
            goTo={
              goTo === null
                ? null
                : {
                    name: view.players[goTo].name,
                    bases: `${model.seats.map((seat) => `${view.players[seat].name}’s`).join(" or ")} Base`,
                    onPress: () => {
                      show(goTo);
                    },
                  }
            }
            onOpen={openSheet}
            leaving={leaving}
            continuing={continuing}
          />
          <HandDock
            view={view}
            onRead={reader({ kind: "hand" })}
            picks={
              build !== null
                ? new Set(build.modules.keys())
                : model.where === "hand"
                  ? picks
                  : undefined
            }
          />
          {build !== null && module !== null && (
            <BuildBar
              view={view}
              build={build}
              overflow={!places.all}
              onRead={reader({ kind: "hand" })}
              onList={() => {
                openSheet("decision");
              }}
            />
          )}
        </ArmContext>
        <NavBar view={view} covered={ui.reader !== null} onOpen={openSheet} />
        <TableSheets
          view={view}
          game={game}
          log={log}
          history={history}
          sinceChoice={sinceChoice}
          dropped={dropped}
          leaving={leaving}
          continuing={continuing}
          model={model}
          open={ui.sheet}
          alone={ui.alone}
          look={look}
          lookIsCurrent={current}
          covered={ui.reader !== null}
          onOpen={openSheet}
          onRead={reader}
        />
        {ui.reader !== null && (
          <Reader
            view={view}
            reading={ui.reader}
            onRead={reader(ui.reader.group)}
            onClose={() => {
              dispatch({ type: "close-reader" });
            }}
            choices={choices(ui.reader.group)}
            onSent={closeAll}
            steps={ui.reader.group.kind === "hand" ? steps : undefined}
          />
        )}
      </div>
    </CommitContext>
  );
}
