// The sheet that lies over the phone table, one at a time (architecture, Phone
// table, Sheets): Supply, the Discard, the Log, More, your decision, a hand you
// looked at, or the result. The reader lies over it. One `Sheet` stays mounted
// while they change. The Stations switched on for a Flip are kept above it, so
// that hiding the sheet to look at the table loses nothing.

import { useContext } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { StationsContext } from "../table/flip/selection.ts";
import type { LogEvent } from "../table/Log.tsx";
import { DiscardBody, Piles, SupplyBody } from "./CardGrid.tsx";
import type { DecisionModel } from "./decision-model.ts";
import { decisionParts } from "./DecisionSheet.tsx";
import type { Continuing, Leaving } from "../sending.ts";
import { logParts } from "./LogSheet.tsx";
import type { Look } from "./look.ts";
import { moreParts } from "./MoreSheet.tsx";
import { resultParts } from "./ResultSheet.tsx";
import { seenLabel, seenParts } from "./SeenHand.tsx";
import { useOnSide } from "./shell.ts";
import { Sheet, type Settles, type SheetParts } from "./Sheet.tsx";
import type { Group, SheetName } from "./ui.ts";

interface TableSheetsProps {
  readonly view: GameView;
  readonly game: string;
  readonly log: readonly string[];
  readonly history: readonly LogEvent[];
  readonly sinceChoice: number | null;
  readonly model: DecisionModel;
  readonly open: SheetName | null;
  /** The sheet opened by itself. */
  readonly alone: boolean;
  /** The latest hand you looked at, and whether nothing has happened since. */
  readonly look: Look | null;
  readonly lookIsCurrent: boolean;
  /** How many older events were let go. */
  readonly dropped: number;
  readonly leaving: Leaving;
  readonly continuing: Continuing | null;
  readonly onOpen: (sheet: SheetName | null) => void;
  /** The reader lies over the sheet. */
  readonly covered: boolean;
  /** Opens the reader on a card of `group`. */
  readonly onRead: (group: Group) => (instance: string) => void;
}

/**
 * These lie over the button that opens them, or over the table's own, and lead out of the game: a
 * second tap on what opened them, or on what closed the reader over them, does nothing.
 */
const SETTLES: ReadonlySet<SheetName> = new Set(["log", "more", "result"]);

const settlesOf = (open: SheetName, alone: boolean): Settles => {
  if (SETTLES.has(open)) return "uncovered";
  return alone ? "opened" : null;
};

export function TableSheets(props: TableSheetsProps) {
  const { view, model, open, alone, look, lookIsCurrent, covered, leaving, onOpen, onRead } = props;
  const { log, history, sinceChoice, dropped, continuing } = props;
  const { asked } = model;
  const onSide = useOnSide();
  const [chosen, onChoose] = useContext(StationsContext);
  const close = () => {
    onOpen(null);
  };
  const go = (sheet: SheetName) => () => {
    onOpen(sheet);
  };
  const supply = (): SheetParts => {
    const picks = model.where === "supply" ? new Set(model.cards.keys()) : undefined;
    return {
      title:
        picks !== undefined && asked !== null
          ? `Supply · pick a card to ${asked.kind === "draft" ? "Draft" : "Resell"}`
          : `Supply · ${String(view.supply.length)}`,
      body: <SupplyBody view={view} onRead={onRead({ kind: "supply" })} picks={picks} />,
      foot: <Piles view={view} onDiscard={go("discard")} />,
    };
  };
  const parts = (): SheetParts | null => {
    switch (open) {
      case null:
        return null;
      case "supply":
        return supply();
      case "discard":
        return {
          title: `Discard · ${String(view.discardCount)}`,
          body: <DiscardBody view={view} onRead={onRead({ kind: "discard" })} />,
        };
      case "log":
        return logParts({ view, lines: log, events: history, sinceChoice, dropped, onRead });
      case "more":
        return moreParts({ view, game: props.game, leaving, onRead });
      case "result":
        return resultParts({ view, events: history, leaving, continuing, onRead, onClose: close });
      case "decision":
        return decisionParts({
          view,
          asked,
          history,
          chosen,
          onChoose,
          // On its side the sheet lies beside the Base: Close alone hides it, and no row is lost.
          hides: model.autoOpen && !onSide,
          onSide,
          onRead,
          look:
            look !== null && lookIsCurrent
              ? { label: seenLabel(view, look), onOpen: go("seen") }
              : null,
          onClose: close,
        });
      case "seen":
        return look === null
          ? null
          : seenParts({
              view,
              look,
              onRead,
              onChoice: lookIsCurrent && model.autoOpen ? go("decision") : null,
            });
    }
  };
  const drawn = parts();
  if (open === null || drawn === null) return null;
  return (
    <Sheet
      {...drawn}
      name={open}
      onClose={close}
      covered={covered}
      settles={settlesOf(open, alone)}
      rises={alone}
    />
  );
}
