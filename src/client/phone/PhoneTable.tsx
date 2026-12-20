// The phone table (architecture, Phone table; docs/working/mobile-take2/concept.md).
// Four fixed parts: the seat tabs, the stage with one whole Base, the prompt
// and the hand, over the bar. It draws `view` and holds the interface state.
// A tap on a card opens the reader; Supply and the Discard open as sheets.
// Nothing on it sends a choice yet.

import { useReducer } from "react";
import type { KeyboardEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { assetUrl } from "../base.ts";
import { BaseCanvas } from "./BaseCanvas.tsx";
import { DiscardBody, SupplyBody } from "./CardGrid.tsx";
import { HandDock } from "./HandDock.tsx";
import { NavBar } from "./NavBar.tsx";
import { Reader } from "./Reader.tsx";
import { Sheet } from "./Sheet.tsx";
import { initialUi, seatOrder, uiReducer, type Group } from "./ui.ts";
import styles from "./phone.module.css";

type Player = GameView["players"][number];

interface PhoneTableProps {
  readonly view: GameView;
  /** One sentence per event, oldest first. */
  readonly log: readonly string[];
}

const STAGE_ID = "phone-stage-panel";

function Badge({ name }: { readonly name: string }) {
  return <img className={styles.badge} src={assetUrl(`brand/badges/${name}.webp`)} alt="" />;
}

function Achievements({ player }: { readonly player: Player }) {
  return player.achievements.map((name) => (
    <img
      key={name}
      className={styles.achievement}
      src={assetUrl(`brand/achievements/${name}.webp`)}
      alt={`Achievement ${name}`}
    />
  ));
}

const ORBS = [
  ["red", "Red"],
  ["blue", "Blue"],
  ["yellow", "Yellow"],
  ["wild", "Wild"],
] as const;

function Orbs({ orbs }: { readonly orbs: Player["base"]["orbs"] }) {
  return (
    <span className={styles.orbs}>
      {ORBS.map(([key, name]) => (
        <span key={key} aria-label={`${name} Orbs ${String(orbs[key])}`}>
          <i className={styles.orb} data-orb={key} />
          {orbs[key]}
        </span>
      ))}
    </span>
  );
}

interface SeatTabsProps {
  readonly view: GameView;
  readonly order: readonly number[];
  readonly shown: number;
  readonly onShow: (seat: number) => void;
}

function SeatTabs({ view, order, shown, onShow }: SeatTabsProps) {
  const deciding = view.pending?.seat ?? null;
  const move = (event: KeyboardEvent, seat: number) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (by === undefined) return;
    const next = order[(order.indexOf(seat) + by + order.length) % order.length];
    onShow(next);
    document.getElementById(`phone-tab-${String(next)}`)?.focus();
  };
  return (
    <div
      className={styles.tabs}
      role="tablist"
      aria-label="Players"
      data-wide={
        view.players.some(({ credits, colonists }) => credits > 9 || colonists > 9) ? "" : undefined
      }
    >
      {order.map((seat) => {
        const player = view.players[seat];
        const you = seat === view.you;
        const label =
          `${player.name}${you ? " (you)" : ""}: ${String(player.credits)} Credits, ` +
          `${String(player.colonists)} colonists, ${String(player.achievements.length)} achievements` +
          (seat === deciding ? ", deciding" : "");
        return (
          <button
            key={seat}
            id={`phone-tab-${String(seat)}`}
            type="button"
            role="tab"
            className={styles.tab}
            aria-selected={seat === shown}
            aria-controls={STAGE_ID}
            aria-label={label}
            tabIndex={seat === shown ? 0 : -1}
            data-deciding={seat === deciding ? "" : undefined}
            onClick={() => {
              onShow(seat);
            }}
            onKeyDown={(event) => {
              move(event, seat);
            }}
          >
            <span className={styles.tabName}>
              <span className={styles.ellipsis}>{player.name}</span>
              {you && <small>you</small>}
            </span>
            <span className={styles.tabCounters}>
              <span data-counter="credits">
                <Badge name="credits" />
                {player.credits}
              </span>
              <span data-counter="colonists">
                <Badge name="colonists" />
                {player.colonists}
              </span>
              <span data-counter="achievements">
                <Badge name="scientific-achievement" />
                {player.achievements.length}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function StageHeader({ view, player }: { readonly view: GameView; readonly player: Player }) {
  const mine = player.seat === view.you;
  const { targets } = view;
  return (
    <header className={styles.stageHead}>
      <div className={styles.headLine}>
        <h2 className={styles.ellipsis}>{mine ? "Your Base" : `${player.name}’s Base`}</h2>
        <span className={styles.counters}>
          <span aria-label={`Credits ${String(player.credits)} of ${String(targets.credits)}`}>
            <Badge name="credits" />
            {player.credits}/{targets.credits}
          </span>
          <span
            aria-label={`Colonists ${String(player.colonists)} of ${String(targets.colonists)}`}
          >
            <Badge name="colonists" />
            {player.colonists}/{targets.colonists}
          </span>
          <span
            aria-label={`Achievements ${String(player.achievements.length)} of ${String(targets.achievements)}`}
          >
            <Badge name="scientific-achievement" />
            {player.achievements.length}/{targets.achievements}
          </span>
        </span>
        <span className={styles.shortDetails}>
          <Orbs orbs={player.base.orbs} />
          <Achievements player={player} />
        </span>
      </div>
      <div className={styles.headDetails}>
        <span>Orbs</span>
        <Orbs orbs={player.base.orbs} />
        <span className={styles.push}>
          <Achievements player={player} />
          {player.achievements.length > 0 && " · "}Hand {player.handSize}
        </span>
      </div>
    </header>
  );
}

/** What each decision asks: the line for you, and the words after another player's name. */
const ASKS: Readonly<Record<string, readonly [string, string]>> = {
  main_action: ["Your turn: main action", "is choosing a main action"],
  draft: ["Draft a card", "is drafting a card"],
  build: ["Build", "is building"],
  agent: ["Play an Agent", "may play an Agent"],
  discard: ["Discard", "is discarding"],
  resell: ["Resell", "is reselling"],
  target: ["Choose a target", "is choosing a target"],
  defence: ["Defend", "is deciding on a defence"],
  defer: ["Now or later", "is deciding when"],
  order: ["Choose the order", "is choosing an order"],
  choose_one: ["Choose one", "is choosing one"],
  flip: ["Flip Stations", "is flipping Stations"],
  steal_module: ["Steal a Module", "is choosing a Module to steal"],
  exchange_station: ["Exchange Stations", "is exchanging Stations"],
};

/** The log names players by seat; the table names them by name. */
function withNames(text: string, players: GameView["players"]): string {
  return text.replace(/\bPlayer (\d)\b/g, (whole, seat: string) => {
    return players[Number(seat) - 1]?.name ?? whole;
  });
}

function Prompt({ view, log }: PhoneTableProps) {
  const { pending } = view;
  const yours = pending !== null && pending.seat === view.you;
  const last = log.at(-1);
  let line: string;
  if (view.result !== null) line = "The game is over";
  else if (pending === null) line = "Waiting for the next decision";
  else if (yours) line = ASKS[pending.kind]?.[0] ?? "Your decision";
  else {
    const who = view.players[pending.seat]?.name ?? `Seat ${String(pending.seat + 1)}`;
    line = `${who} ${ASKS[pending.kind]?.[1] ?? "is deciding"}`;
  }
  return (
    <section
      className={styles.prompt}
      aria-label={yours ? "Your decision" : "Decision"}
      aria-live="polite"
      data-yours={yours ? "" : undefined}
    >
      <p className={styles.promptLine}>{line}</p>
      {last !== undefined && (
        <p className={styles.promptLast}>Last: {withNames(last, view.players)}</p>
      )}
    </section>
  );
}

export function PhoneTable({ view, log }: PhoneTableProps) {
  const order = seatOrder(view.players.length, view.you);
  const [ui, dispatch] = useReducer(uiReducer, view.you, initialUi);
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
  return (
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
      <Prompt view={view} log={log} />
      <HandDock view={view} onRead={reader({ kind: "hand" })} />
      <NavBar
        view={view}
        onOpen={(sheet) => {
          dispatch({ type: "sheet", sheet });
        }}
      />
      {ui.sheet === "supply" && (
        <Sheet title={`Supply · ${String(view.supply.length)}`} onClose={closeSheet}>
          <SupplyBody
            view={view}
            onRead={reader({ kind: "supply" })}
            onDiscard={() => {
              dispatch({ type: "sheet", sheet: "discard" });
            }}
          />
        </Sheet>
      )}
      {ui.sheet === "discard" && (
        <Sheet title={`Discard · ${String(view.discardCount)}`} onClose={closeSheet}>
          <DiscardBody view={view} onRead={reader({ kind: "discard" })} />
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
        />
      )}
    </div>
  );
}
