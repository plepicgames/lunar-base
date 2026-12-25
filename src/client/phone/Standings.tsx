// Everyone's counters against their targets, one row a player (architecture,
// Phone table): in the More sheet, where they carry the badges that the narrow
// seat tabs leave out, and in the Result, where a met target is marked. Your
// own Influences are counted; about another player's the row says nothing.

import type { GameView } from "../../protocol/messages.ts";
import { COUNTERS, INFLUENCES_WIN, TO_WIN } from "../words/goal.ts";
import { Achievements, Badge } from "./Players.tsx";
import { You } from "./StationSwitches.tsx";
import styles from "./More.module.css";

type Player = GameView["players"][number];

const countOf = (player: Player, counter: (typeof COUNTERS)[number][0]) =>
  counter === "achievements" ? player.achievements.length : player[counter];

/** The Influences in your own hand, the only ones this view knows, or null without the option. */
function influencesOf(view: GameView, player: Player): number | null {
  if (!view.config.influences || player.seat !== view.you) return null;
  return view.hand.filter(({ cardId }) => /^(ks-)?inf-/.test(cardId)).length;
}

interface StandingsProps {
  readonly view: GameView;
  /** The game is over: mark what was met, and say who won and with how much. */
  readonly final?: boolean;
}

export function Standings({ view, final = false }: StandingsProps) {
  const { result, targets } = view;
  const winners = result?.winners ?? [];
  const wins = ({ seat }: Player) => final && winners.includes(seat);
  // The winners come first at the end: six rows do not all show on a small phone.
  const rows = [...view.players].sort((a, b) => Number(wins(b)) - Number(wins(a)));
  return (
    <ul className={styles.players} aria-label="Players">
      {rows.map((player) => {
        const influences = influencesOf(view, player);
        const won = wins(player);
        return (
          <li key={player.seat} className={styles.player} data-won={won ? "" : undefined}>
            <p className={styles.name}>
              <b>
                <You view={view} player={player} />
              </b>
              {!final && !player.connected && player.kind === "human" && <span>away</span>}
              {won && <span className={styles.winner}>Winner</span>}
              {final && result !== null && (
                <span className={styles.score}>score {result.scores[player.seat] ?? 0}</span>
              )}
            </p>
            <p className={styles.counters}>
              {COUNTERS.map(([counter, name, badge]) => {
                const value = countOf(player, counter);
                const met = final && value >= targets[counter];
                return (
                  <span
                    key={counter}
                    role="img"
                    aria-label={`${name} ${String(value)} of ${String(targets[counter])}${met ? ", met" : ""}`}
                    data-met={met ? "" : undefined}
                  >
                    <Badge name={badge} />
                    {value}/{targets[counter]}
                    {met && " ✓"}
                  </span>
                );
              })}
              {player.achievements.length > 0 && (
                <span className={styles.icons}>
                  <Achievements player={player} />
                </span>
              )}
              {!final && <span>Hand {player.handSize}</span>}
              {!final && influences !== null && <span>Influences {influences}/4</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** What wins, with the badge of each: the legend of the numbers on the seat tabs. */
export function Targets({ view }: { readonly view: GameView }) {
  return (
    <p className={styles.targets}>
      <span>{TO_WIN}</span>
      {COUNTERS.map(([counter, name, badge]) => (
        <span key={counter}>
          <Badge name={badge} />
          {view.targets[counter]} <span className={styles.long}>{name}</span>
        </span>
      ))}
      {view.config.influences && (
        <>
          <span className={styles.long}>{INFLUENCES_WIN}</span>
          <span className={styles.short}>or 4 Influences</span>
        </>
      )}
    </p>
  );
}
