// The phone table (architecture, Phone table; docs/working/mobile-take2/concept.md).
// Four fixed parts: the seat tabs, the stage with one whole Base, the prompt
// and the hand, over the bar. It draws `view` and holds the interface state.
// A tap on a card opens the reader; Supply and the Discard open as sheets.
// Only `CommitButton` sends: this file hands `onDecide` to the committer and
// to nothing else. A new decision moves the table by itself only at rest
// (concept, rule 6); otherwise the prompt pulses.
// A Build is placed on the stage: a Module picked in the reader shows its
// places on your Base, and the Build bar takes the room of the prompt and the
// hand, so the stage keeps its size. The selection is `useBuild`'s, as on the
// desktop.

import { useReducer, useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { BUILD, useBuild } from "../table/build/Build.tsx";
import { useArrival } from "./arrival.ts";
import { BaseCanvas } from "./BaseCanvas.tsx";
import { BuildBar } from "./BuildBar.tsx";
import { DiscardBody, Piles, SupplyBody } from "./CardGrid.tsx";
import { CommitContext, useCommitter } from "./commit.ts";
import { DecisionBody } from "./DecisionSheet.tsx";
import { decisionModel, sheetTitle } from "./decision-model.ts";
import { HandDock } from "./HandDock.tsx";
import { NavBar } from "./NavBar.tsx";
import { SeatTabs, STAGE_ID, StageHeader } from "./Players.tsx";
import { Prompt } from "./Prompt.tsx";
import { Reader } from "./Reader.tsx";
import { Sheet } from "./Sheet.tsx";
import { initialUi, seatOrder, uiReducer, type Group } from "./ui.ts";
import styles from "./phone.module.css";

interface PhoneTableProps {
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
  readonly onDecide: (decision: string, option: string) => void;
  /** The connection is down: a choice sent may be lost, so it may be sent again. */
  readonly interrupted?: boolean;
}

export function PhoneTable({ view, log, onDecide, interrupted = false }: PhoneTableProps) {
  const order = seatOrder(view.players.length, view.you);
  const [ui, dispatch] = useReducer(uiReducer, view.you, initialUi);
  const committer = useCommitter(view, onDecide, interrupted);
  const model = decisionModel(view);
  const pulse = useArrival(view, model, ui, dispatch);
  const picks = new Set(model.cards.keys());
  const build = useBuild(view, model.asked?.kind === BUILD ? model.asked : null, () => {
    // A Module was picked in the reader: its places are on your Base.
    closeAll();
    if (view.you !== null) dispatch({ type: "show", seat: view.you });
  });
  const module = build?.selection.module ?? null;
  const [least, setLeast] = useState(1);
  const shown = view.players[ui.shown] ?? view.players[order[0]];
  const place = order.indexOf(shown.seat);
  const mine = shown.seat === view.you;
  const offer = mine ? build?.offer : undefined;
  const zoomed = ui.camera.scale > least + 0.01;
  const show = (seat: number) => {
    dispatch({ type: "show", seat });
  };
  const reader = (group: Group) => (instance: string) => {
    dispatch({ type: "read", group, instance });
  };
  const closeSheet = () => {
    dispatch({ type: "sheet", sheet: null });
  };
  const closeAll = () => {
    dispatch({ type: "close-reader" });
    closeSheet();
  };
  // The reader's buttons: a card of the group the decision's cards lie in, and of your Base.
  const answers = (group: Group) => {
    const kind = group.kind === "base" ? (group.seat === view.you ? "base" : null) : group.kind;
    return kind !== null && kind === model.where;
  };
  // "Build this Module" on a Module of your hand that the engine lets you build.
  const steps = (instance: string) => {
    const pick = module === instance ? undefined : build?.modules.get(instance);
    return pick === undefined ? [] : [{ label: "Build this Module", onPress: pick.onPress }];
  };
  const supplyTitle =
    model.where === "supply" && model.asked !== null
      ? `Supply · pick a card to ${model.asked.kind === "draft" ? "Draft" : "Resell"}`
      : `Supply · ${String(view.supply.length)}`;
  return (
    <CommitContext value={committer}>
      <div
        className={styles.table}
        data-layout="phone"
        data-placing={module === null ? undefined : ""}
        onContextMenu={(event) => {
          event.preventDefault();
        }}
      >
        <SeatTabs view={view} order={order} shown={shown.seat} onShow={show} />
        <section
          id={STAGE_ID}
          role="tabpanel"
          aria-label={mine ? "Your Base" : `${shown.name}’s Base`}
          className={styles.stage}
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
            glow={mine && model.where === "base" ? picks : undefined}
            onCamera={(camera) => {
              dispatch({ type: "camera", camera });
            }}
            onTurn={(by) => {
              dispatch({ type: "turn", by, order });
            }}
            onRead={reader({ kind: "base", seat: shown.seat })}
            offer={offer}
            onLeast={setLeast}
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
        <Prompt
          view={view}
          log={log}
          // Under the Build bar it has no buttons: they are drawn new, and wait, when it is back.
          model={module === null ? model : { ...model, loose: [], opens: null }}
          pulse={pulse}
          onOpen={(what) => {
            dispatch({ type: "sheet", sheet: what });
          }}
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
            overflow={least > 1}
            away={!mine}
            onRead={reader({ kind: "hand" })}
            onList={() => {
              dispatch({ type: "sheet", sheet: "decision" });
            }}
          />
        )}
        <NavBar
          view={view}
          onOpen={(sheet) => {
            dispatch({ type: "sheet", sheet });
          }}
        />
        {ui.sheet === "supply" && (
          <Sheet
            title={supplyTitle}
            onClose={closeSheet}
            foot={
              <Piles
                view={view}
                onDiscard={() => {
                  dispatch({ type: "sheet", sheet: "discard" });
                }}
              />
            }
          >
            <SupplyBody
              view={view}
              onRead={reader({ kind: "supply" })}
              picks={model.where === "supply" ? picks : undefined}
            />
          </Sheet>
        )}
        {ui.sheet === "discard" && (
          <Sheet title={`Discard · ${String(view.discardCount)}`} onClose={closeSheet}>
            <DiscardBody view={view} onRead={reader({ kind: "discard" })} />
          </Sheet>
        )}
        {ui.sheet === "decision" && (
          <Sheet
            title={model.asked === null ? "Your decision" : sheetTitle(model.asked.kind)}
            onClose={closeSheet}
          >
            <DecisionBody view={view} asked={model.asked} onSent={closeSheet} />
          </Sheet>
        )}
        {ui.reader !== null && (
          <Reader
            view={view}
            reading={ui.reader}
            onRead={reader(ui.reader.group)}
            onClose={() => {
              dispatch({ type: "close-reader" });
            }}
            choices={(instance) =>
              ui.reader !== null && answers(ui.reader.group)
                ? (model.cards.get(instance) ?? [])
                : []
            }
            onSent={closeAll}
            steps={ui.reader.group.kind === "hand" ? steps : undefined}
          />
        )}
      </div>
    </CommitContext>
  );
}
