// One player's public counters: Credits, colonists and achievements each
// against its target, the Orbs of the Base by colour, and the hand size as a
// number on a Deck back. Opponents
// and you use this one component. It draws only what the view publishes: no
// opponent Influences, and no card of an opponent hand (architecture, Hidden information).

import type { GameView } from "../../protocol/messages.ts";
import { useId } from "react";
import { assetUrl } from "../base.ts";
import { Card, DECK_BACK } from "../cards/Card.tsx";
import { endsInSeat } from "../words/decisions.ts";
import styles from "./Counters.module.css";

type Player = GameView["players"][number];

interface CountersProps {
  readonly player: Player;
  readonly targets: GameView["targets"];
  /** The name as the group is announced; defaults to the player's name. */
  readonly label?: string;
  /** Present only for the owner when the Influence option is on. */
  readonly influenceCount?: number;
  /** The game waits for this player, who need not be the one whose turn it is. */
  readonly deciding?: boolean;
}

interface CounterProps {
  readonly name: string;
  readonly value: number;
  readonly target: number;
  readonly badge: string;
  readonly tone: string;
}

function Counter({ name, value, target, badge, tone }: CounterProps) {
  return (
    <span
      role="group"
      aria-label={`${name} ${String(value)} of ${String(target)}`}
      className={`${styles.counter} ${tone}`}
    >
      <img className={styles.badge} src={assetUrl(`brand/badges/${badge}.webp`)} alt="" />
      <span className={styles.value}>
        {value}/{target}
      </span>
    </span>
  );
}

function CreditDial({ value, target }: { readonly value: number; readonly target: number }) {
  const limit = Math.max(target, value, 1);
  const angle = -150 + (300 * Math.max(0, value)) / limit;
  const position = (number: number) => ((-240 + (number * 300) / limit) * Math.PI) / 180;
  const labels = [0, Math.round(limit / 2), limit];
  return (
    <span
      role="group"
      aria-label={`Credits ${String(value)} of ${String(target)}`}
      className={styles.dial}
    >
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
        {labels.map((label) => (
          <text
            key={label}
            x={40 + 23 * Math.cos(position(label))}
            y={40 + 23 * Math.sin(position(label))}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {label}
          </text>
        ))}
        <g className={styles.dialMarker} style={{ transform: `rotate(${String(angle)}deg)` }}>
          <circle cx="40" cy="5" r="4" fill="currentColor" />
        </g>
      </svg>
      <span className={styles.dialReadout}>
        <span>{value}</span>/<span>{target}</span>
      </span>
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
      role="group"
      aria-label={`Orbs. ${says.charAt(0).toUpperCase()}${says.slice(1)}`}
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
      <header className={styles.heading} data-name-seat={endsInSeat(player.name) ? "" : undefined}>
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
        <Counter
          name="Colonists"
          value={player.colonists}
          target={targets.colonists}
          badge="colonists"
          tone={styles.colonists}
        />
        <span
          role="group"
          aria-label={`Hand ${String(player.handSize)} cards`}
          className={styles.hand}
        >
          <Card cardId={DECK_BACK} width={28} />
          <span className={styles.handSize}>{player.handSize}</span>
        </span>
        <OrbTotals orbs={player.base.orbs} />
        <span
          role="group"
          aria-label={`Achievements ${String(player.achievements.length)} of ${String(targets.achievements)}`}
          className={`${styles.counter} ${styles.achievements}`}
        >
          <img
            className={styles.badge}
            src={assetUrl("brand/badges/scientific-achievement.webp")}
            alt=""
          />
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
            role="group"
            aria-label={`Influences ${String(influenceCount)} of 4`}
            className={`${styles.counter} ${styles.influences}`}
          >
            <span className={styles.value}>{influenceCount}/4</span>
          </span>
        )}
      </div>
    </section>
  );
}
