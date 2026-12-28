// The players on the phone table (architecture, Phone table): the seat tabs,
// one per player with three counters, and the stage's header that names the
// Base in view with its counters, Orbs, achievements and hand size. A tab is
// named by what it draws, with words after each number for a screen reader. It only
// shows that player's Base; nothing here sends.

import { Fragment, type KeyboardEvent } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { assetUrl } from "../base.ts";
import { NamedText } from "../table/NamedText.tsx";
import { COUNTERS, achievementName, conditionsOf, countOf } from "../words/goal.ts";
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
      alt={achievementName(name)}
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
        <span key={key} role="img" aria-label={`${name} Orbs ${String(orbs[key])}`}>
          <i className={styles.orb} data-orb={key} />
          {orbs[key]}
        </span>
      ))}
    </span>
  );
}

/**
 * The badges' own pictures, a coin, a person and a double helix, in the colour of the number and
 * simple enough to tell apart at 9 px: for tabs too narrow for the badges.
 */
const SIGNS = {
  credits: (
    <path
      fillRule="evenodd"
      d="M5 0a5 5 0 1 0 0 10A5 5 0 0 0 5 0Zm2.3 3.4a2.9 2.9 0 1 0 0 3.2L6.1 5.8a1.4 1.4 0 1 1 0-1.6Z"
    />
  ),
  colonists: (
    <path d="M5 0a2.4 2.4 0 1 0 0 4.8A2.4 2.4 0 0 0 5 0ZM1.2 10V8.2a3 3 0 0 1 3-3h1.6a3 3 0 0 1 3 3V10Z" />
  ),
  achievements: (
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      d="M1.8 0C1.8 5 8.2 5 8.2 10M8.2 0C8.2 5 1.8 5 1.8 10M2.4 1.4h5.2M2.4 8.6h5.2"
    />
  ),
} as const;

interface CounterProps {
  readonly name: keyof typeof SIGNS;
  readonly badge: string;
  readonly value: number;
  /** What a screen reader hears after the number. */
  readonly words: string;
}

/** A number of a seat tab with its badge, or with its sign when the tab is narrow. */
function Counter({ name, badge, value, words }: CounterProps) {
  return (
    <span data-counter={name} data-credits={name === "credits" ? "" : undefined}>
      <Badge name={badge} />
      <svg className={styles.sign} viewBox="0 0 10 10" aria-hidden="true">
        {SIGNS[name]}
      </svg>
      {value}
      <span className={styles.heard}> {words}</span>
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
        const more =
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
            tabIndex={seat === shown ? 0 : -1}
            data-seat={seat}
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
              <span className={styles.ellipsis}>
                <NamedText row text={`Player ${String(seat + 1)}`} players={view.players} />
              </span>
              {you && <small> you</small>}
            </span>{" "}
            <span className={styles.tabCounters}>
              {COUNTERS.map(([counter, name, badge], at) => (
                <Fragment key={counter}>
                  {at > 0 && " "}
                  <Counter
                    name={counter}
                    badge={badge}
                    value={countOf(player, counter)}
                    words={at < COUNTERS.length - 1 ? `${name},` : name + more}
                  />
                </Fragment>
              ))}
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
  return (
    <header className={styles.stageHead}>
      <div className={styles.headLine}>
        <h2 className={styles.ellipsis} aria-label={mine ? undefined : `${player.name}’s Base`}>
          {mine ? (
            "Your Base"
          ) : (
            <NamedText
              row
              text={`Player ${String(player.seat + 1)}’s Base`}
              players={view.players}
            />
          )}
        </h2>
        <span className={styles.counters}>
          {conditionsOf(player, view.targets, null).map(
            ({ counter, badge, value, target, says }) => (
              <span key={counter} role="img" aria-label={says}>
                <Badge name={badge} />
                {value}/{target}
              </span>
            ),
          )}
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
