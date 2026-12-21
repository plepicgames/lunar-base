// The phone table (architecture, Phone table; docs/working/mobile-take2/concept.md).
// Four fixed parts: the seat tabs, the stage with one whole Base, the prompt
// and the hand, over the bar. It draws `view` and holds the interface state.
// A tap on a card opens the reader; Supply and the Discard open as sheets.
// Only `CommitButton` sends: this file hands `onDecide` to the committer and
// to nothing else. A new decision moves the table by itself only at rest
// (concept, rule 6); otherwise the prompt pulses.

import { useReducer } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { useArrival } from "./arrival.ts";
import { BaseCanvas } from "./BaseCanvas.tsx";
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
  const shown = view.players[ui.shown] ?? view.players[order[0]];
  const place = order.indexOf(shown.seat);
  const mine = shown.seat === view.you;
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
  const supplyTitle =
    model.where === "supply" && model.asked !== null
      ? `Supply · pick a card to ${model.asked.kind === "draft" ? "Draft" : "Resell"}`
      : `Supply · ${String(view.supply.length)}`;
  return (
    <CommitContext value={committer}>
      <div
        className={styles.table}
        data-layout="phone"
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
          data-zoomed={ui.camera.scale > 1 ? "" : undefined}
        >
          <StageHeader view={view} player={shown} />
          <BaseCanvas
            base={shown.base}
            camera={ui.camera}
            ends={{ before: place > 0, after: place < order.length - 1 }}
            glow={mine && model.where === "base" ? picks : undefined}
            onCamera={(camera) => {
              dispatch({ type: "camera", camera });
            }}
            onTurn={(by) => {
              dispatch({ type: "turn", by, order });
            }}
            onRead={reader({ kind: "base", seat: shown.seat })}
          />
          {ui.camera.scale > 1 && (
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
          model={model}
          pulse={pulse}
          onOpen={(what) => {
            dispatch({ type: "sheet", sheet: what });
          }}
        />
        <HandDock
          view={view}
          onRead={reader({ kind: "hand" })}
          picks={model.where === "hand" ? picks : undefined}
        />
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
          />
        )}
      </div>
    </CommitContext>
  );
}
