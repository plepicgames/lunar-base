// One player's public counters: Credits, colonists and achievements each
// against its target, the Orbs of the Base by colour, and the hand size as a
// number on a Deck back. Opponents
// and you use this one component. It draws only what the view publishes: no
// opponent Influences, and no card of an opponent hand (architecture, Hidden information).

import type { GameView } from "../../protocol/messages.ts";
import { useId } from "react";
import { assetUrl } from "../base.ts";
import { Card, DECK_BACK } from "../cards/Card.tsx";
import type { Named } from "../words/decisions.ts";
import { COUNTERS, INFLUENCES } from "../words/goal.ts";
import styles from "./Counters.module.css";

type Player = GameView["players"][number];

interface CountersProps {
  readonly player: Player & Named;
  readonly targets: GameView["targets"];
  /** The name as the group is announced; defaults to the player's name. */
  readonly label?: string;
  /** Present only for the owner when the Influence option is on. */
  readonly influenceCount?: number;
  /** The game waits for this player, who need not be the one whose turn it is. */
  readonly deciding?: boolean;
}

/** What a group of numbers is called, for a screen reader and, over it, for a mouse. */
const called = (text: string) => ({ role: "group", "aria-label": text, title: text }) as const;

const BADGES = [...COUNTERS, INFLUENCES] as const;
type Counted = (typeof BADGES)[number][0];

/** The badge of one way to win, in the counter's own colour: beside its number, on the dial, in the goal. */
export function Badge({ of }: { readonly of: Counted }) {
  const file = BADGES.find(([counter]) => counter === of)?.[2] ?? of;
  return (
    <img
      className={styles.badge}
      data-badge={of}
      src={assetUrl(`brand/badges/${file}.webp`)}
      alt=""
    />
  );
}

/**
 * The value ring. The badge in the gap at its foot says what it counts, so that it is not taken for
 * a clock.
 */
function CreditDial({ value, target }: { readonly value: number; readonly target: number }) {
  const limit = Math.max(target, value, 1);
  const angle = -150 + (300 * Math.max(0, value)) / limit;
  const position = (number: number) => ((-240 + (number * 300) / limit) * Math.PI) / 180;
  return (
    <span {...called(`Credits ${String(value)} of ${String(target)}`)} className={styles.dial}>
      <svg className={styles.dialRing} viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="35" fill="none" stroke="currentColor" strokeWidth="1" />
        {Array.from({ length: limit + 1 }, (_, number) => {
          const tickAngle = position(number);
          return (
            <line
              key={number}
              data-credit-tick={number}
              data-current={number === value ? "true" : undefined}
              x1={40 + 31 * Math.cos(tickAngle)}
              y1={40 + 31 * Math.sin(tickAngle)}
              x2={40 + 35 * Math.cos(tickAngle)}
              y2={40 + 35 * Math.sin(tickAngle)}
              stroke="currentColor"
              strokeWidth={number === value ? 2 : 1}
            />
          );
        })}
        <g className={styles.dialMarker} style={{ transform: `rotate(${String(angle)}deg)` }}>
          <circle cx="40" cy="5" r="4" fill="currentColor" />
        </g>
      </svg>
      <span className={styles.dialReadout}>
        <span>{value}</span>/<span>{target}</span>
      </span>
      <Badge of="credits" />
    </span>
  );
}

/** Each colour with the letter that says it too, in the order of the phone table. */
const ORBS = [
  ["red", "R"],
  ["blue", "B"],
  ["yellow", "Y"],
  ["wild", "W"],
] as const;

/** The Orbs of a public Base, which set prices and income (R5.8). A zero is said too. */
function OrbTotals({ orbs }: { readonly orbs: Player["base"]["orbs"] }) {
  const says = ORBS.map(([colour]) => `${colour} ${String(orbs[colour])}`).join(", ");
  return (
    <span
      {...called(`Orbs. ${says.charAt(0).toUpperCase()}${says.slice(1)}`)}
      className={styles.orbs}
    >
      {ORBS.map(([colour, letter]) => (
        <span key={colour} className={styles.orb} data-orb={colour} aria-hidden="true">
          <b>{letter}</b>
          <span>{orbs[colour]}</span>
        </span>
      ))}
    </span>
  );
}

export function Counters({
  player,
  targets,
  label,
  influenceCount,
  deciding = false,
}: CountersProps) {
  const says = useId();
  return (
    <section
      role="group"
      aria-label={label ?? player.name}
      className={styles.counters}
      data-seat={player.seat}
      data-deciding={deciding ? "" : undefined}
      aria-describedby={deciding ? says : undefined}
    >
      {deciding && (
        <span id={says} hidden>
          Deciding
        </span>
      )}
      <header className={styles.heading} data-name-seat={player.own !== undefined ? "" : undefined}>
        <span className={styles.who}>
          <span className={styles.name}>{player.name}</span>
          <span className={styles.pointer} data-pointer="" aria-hidden="true" />
        </span>
        <span className={styles.kind}>{player.kind === "bot" ? "non-human" : "human"}</span>
        {player.connected ? (
          // The ordinary state takes no room: only a lost connection is drawn.
          <span className={styles.heard} data-heard="">
            connected
          </span>
        ) : (
          <span className={styles.disconnected}>● away</span>
        )}
      </header>
      <div className={styles.row}>
        <CreditDial value={player.credits} target={targets.credits} />
        <span
          {...called(`Colonists ${String(player.colonists)} of ${String(targets.colonists)}`)}
          className={`${styles.counter} ${styles.colonists}`}
        >
          <Badge of="colonists" />
          <span className={styles.value}>
            {player.colonists}/{targets.colonists}
          </span>
        </span>
        <span {...called(`Cards in hand: ${String(player.handSize)}`)} className={styles.hand}>
          <Card cardId={DECK_BACK} width={28} />
          <span className={styles.handSize}>{player.handSize}</span>
        </span>
        <OrbTotals orbs={player.base.orbs} />
        <span
          {...called(
            `Achievements ${String(player.achievements.length)} of ${String(targets.achievements)}`,
          )}
          className={`${styles.counter} ${styles.achievements}`}
        >
          <Badge of="achievements" />
          <span className={styles.value}>
            {player.achievements.length}/{targets.achievements}
          </span>
          <span className={styles.icons}>
            {player.achievements.map((name) => (
              <img
                key={name}
                className={styles.icon}
                src={assetUrl(`brand/achievements/${name}.webp`)}
                alt={`Achievement ${name.replace("_", " ")}`}
              />
            ))}
          </span>
        </span>
        {influenceCount === undefined ? null : (
          <span
            {...called(`Influences ${String(influenceCount)} of 4`)}
            className={`${styles.counter} ${styles.influences}`}
          >
            <Badge of="influences" />
            <span className={styles.value}>{influenceCount}/4</span>
          </span>
        )}
      </div>
    </section>
  );
}
