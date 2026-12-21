// The players on the phone table (architecture, Phone table): the seat tabs,
// one per player with three counters, and the stage's header that names the
// Base in view with its counters, Orbs, achievements and hand size. A tab only
// shows that player's Base; nothing here sends.

import type { KeyboardEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { assetUrl } from "../base.ts";
import styles from "./phone.module.css";

type Player = GameView["players"][number];
export const STAGE_ID = "phone-stage-panel";

export function Badge({ name }: { readonly name: string }) {
  return <img className={styles.badge} src={assetUrl(`brand/badges/${name}.webp`)} alt="" />;
}

export function Achievements({ player }: { readonly player: Player }) {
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
  /** The players whose Base holds a card that answers your decision. */
  readonly candidates: readonly number[];
  readonly onShow: (seat: number) => void;
}

export function SeatTabs({ view, order, shown, candidates, onShow }: SeatTabsProps) {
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
          (seat === deciding ? ", deciding" : "") +
          (candidates.includes(seat) ? ", has a card that answers your decision" : "");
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
            data-pick={candidates.includes(seat) ? "" : undefined}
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

export function StageHeader({
  view,
  player,
}: {
  readonly view: GameView;
  readonly player: Player;
}) {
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
          <span className={styles.shortHand}>Hand {player.handSize}</span>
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
