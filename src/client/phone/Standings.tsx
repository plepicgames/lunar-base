// Everyone's counters against their targets, one row a player (architecture,
// Phone table): in the More sheet, where they carry the badges that the narrow
// seat tabs leave out, and in the Result, where a met target is marked. Your
// own Influences are counted; about another player's the row says nothing.

import type { GameView } from "../../protocol/messages.ts";
import { Achievements, Badge } from "./Players.tsx";
import { you } from "./StationSwitches.tsx";
import styles from "./More.module.css";

type Player = GameView["players"][number];

/** The three public ways to win, in the order the tabs show them. */
const COUNTERS = [
  ["credits", "Credits"],
  ["colonists", "colonists"],
  ["achievements", "achievements"],
] as const;

const BADGES = {
  credits: "credits",
  colonists: "colonists",
  achievements: "scientific-achievement",
} as const;

const countOf = (player: Player, counter: keyof typeof BADGES) =>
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
              <b>{you(view, player)}</b>
              {!final && !player.connected && player.kind === "human" && <span>away</span>}
              {won && <span className={styles.winner}>Winner</span>}
              {final && result !== null && (
                <span className={styles.score}>score {result.scores[player.seat] ?? 0}</span>
              )}
            </p>
            <p className={styles.counters}>
              {COUNTERS.map(([counter, name]) => {
                const value = countOf(player, counter);
                const met = final && value >= targets[counter];
                return (
                  <span
                    key={counter}
                    role="img"
                    aria-label={`${name} ${String(value)} of ${String(targets[counter])}${met ? ", met" : ""}`}
                    data-met={met ? "" : undefined}
                  >
                    <Badge name={BADGES[counter]} />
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
      <span>To win:</span>
      {COUNTERS.map(([counter, name]) => (
        <span key={counter}>
          <Badge name={BADGES[counter]} />
          {view.targets[counter]} <span className={styles.long}>{name}</span>
        </span>
      ))}
      {view.config.influences && (
        <>
          <span className={styles.long}>or 4 Influences in your hand at the end of your turn</span>
          <span className={styles.short}>or 4 Influences</span>
        </>
      )}
    </p>
  );
}
