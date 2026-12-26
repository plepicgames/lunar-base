// Everyone's counters against their targets, one row a player (architecture,
// Phone table): in the More sheet, where they carry the badges that the narrow
// seat tabs leave out, and in the Result, where a met target is marked. Your
// own Influences are counted; about another player's the row says nothing
// until the end reveals them.

import type { GameView } from "../../protocol/messages.ts";
import { COUNTERS, conditionsOf, ownInfluences } from "../words/goal.ts";
import { heardAtEnd, type Standing } from "../words/result.ts";
import { Achievements, Badge } from "./Players.tsx";
import { You } from "./StationSwitches.tsx";
import styles from "./More.module.css";

interface StandingsProps {
  readonly view: GameView;
  /** The rows of the end, where what was met is marked, with who won and with how much. */
  readonly final?: readonly Standing[];
}

export function Standings({ view, final }: StandingsProps) {
  const rows: readonly (Pick<Standing, "player" | "conditions"> & Partial<Standing>)[] =
    final ??
    view.players.map((player) => ({
      player,
      conditions: conditionsOf(
        player,
        view.targets,
        player.seat === view.you ? ownInfluences(view) : null,
      ),
    }));
  return (
    <ul className={styles.players} aria-label="Players">
      {rows.map(({ player, conditions, won = false, score }) => {
        const counted = conditions.map((condition) => {
          const { counter, label, badge, value, target, met, says } = condition;
          const marked = final !== undefined && met;
          return (
            <span
              key={counter}
              role="img"
              aria-label={final === undefined ? says : heardAtEnd(condition)}
              data-met={marked ? "" : undefined}
            >
              {counter === "influences" ? `${label} ` : <Badge name={badge} />}
              {value}/{target}
              {marked && " ✓"}
            </span>
          );
        });
        return (
          <li key={player.seat} className={styles.player} data-won={won ? "" : undefined}>
            <p className={styles.name}>
              <b>
                <You view={view} player={player} />
              </b>
              {!final && player.kind === "bot" && <span>non-human</span>}
              {!final && !player.connected && player.kind === "human" && <span>away</span>}
              {won && <span className={styles.winner}>Winner</span>}
              {score !== undefined && <span className={styles.score}>score {score}</span>}
            </p>
            <p className={styles.counters}>
              {counted.slice(0, COUNTERS.length)}
              {player.achievements.length > 0 && (
                <span className={styles.icons}>
                  <Achievements player={player} />
                </span>
              )}
              {!final && <span>Hand {player.handSize}</span>}
              {counted.slice(COUNTERS.length)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
