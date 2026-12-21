// The sheet that lies over the phone table, one at a time (architecture, Phone
// table, Sheets): Supply, the Discard, your decision, or a hand you looked at.
// The reader lies over it. It keeps the Stations switched on for a Flip, so
// that hiding the sheet to look at the table loses nothing.

import { useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { DiscardBody, Piles, SupplyBody } from "./CardGrid.tsx";
import type { DecisionModel } from "./decision-model.ts";
import { DecisionSheet } from "./DecisionSheet.tsx";
import type { Look } from "./look.ts";
import { SeenHand, seenLabel } from "./SeenHand.tsx";
import { Sheet } from "./Sheet.tsx";
import type { Group, SheetName } from "./ui.ts";

interface TableSheetsProps {
  readonly view: GameView;
  readonly model: DecisionModel;
  readonly open: SheetName | null;
  /** The sheet opened by itself. */
  readonly alone: boolean;
  /** The latest hand you looked at, and whether nothing has happened since. */
  readonly look: Look | null;
  readonly lookIsCurrent: boolean;
  readonly onOpen: (sheet: SheetName | null) => void;
  /** The reader lies over the sheet. */
  readonly covered: boolean;
  /** Opens the reader on a card of `group`. */
  readonly onRead: (group: Group) => (instance: string) => void;
}

const NONE: ReadonlySet<number> = new Set();

export function TableSheets(props: TableSheetsProps) {
  const { view, model, open, alone, look, lookIsCurrent, covered, onOpen, onRead } = props;
  const { asked } = model;
  const [stations, setStations] = useState({ decision: "", seats: NONE });
  const picks = model.where === "supply" ? new Set(model.cards.keys()) : undefined;
  const close = () => {
    onOpen(null);
  };
  const go = (sheet: SheetName) => () => {
    onOpen(sheet);
  };
  const title =
    picks !== undefined && asked !== null
      ? `Supply · pick a card to ${asked.kind === "draft" ? "Draft" : "Resell"}`
      : `Supply · ${String(view.supply.length)}`;
  return (
    <>
      {open === "supply" && (
        <Sheet title={title} onClose={close} foot={<Piles view={view} onDiscard={go("discard")} />}>
          <SupplyBody view={view} onRead={onRead({ kind: "supply" })} picks={picks} />
        </Sheet>
      )}
      {open === "discard" && (
        <Sheet title={`Discard · ${String(view.discardCount)}`} onClose={close}>
          <DiscardBody view={view} onRead={onRead({ kind: "discard" })} />
        </Sheet>
      )}
      {open === "decision" && (
        <DecisionSheet
          view={view}
          asked={asked}
          chosen={stations.decision === asked?.id ? stations.seats : NONE}
          onChoose={(seats) => {
            setStations({ decision: asked?.id ?? "", seats });
          }}
          hides={model.autoOpen}
          covered={covered}
          alone={alone}
          onRead={onRead}
          look={
            look !== null && lookIsCurrent
              ? { label: seenLabel(view, look), onOpen: go("seen") }
              : null
          }
          onClose={close}
        />
      )}
      {open === "seen" && look !== null && (
        <SeenHand
          view={view}
          look={look}
          alone={alone}
          onRead={onRead}
          onChoice={lookIsCurrent && model.autoOpen ? go("decision") : null}
          onClose={close}
        />
      )}
    </>
  );
}
